from datetime import datetime, timezone, timedelta
from io import BytesIO
from base64 import b64encode
from PIL import Image
import psycopg


def verify(client, tokens, url, post):
    admin, buyer, seller = tokens

    def get(token, path="me"):
        return client.get("/api/"+path,headers={"cookie":"session="+token})

    def act(token, action, target=0, number=0, body="", status=200, **kw):
        res=post("member/"+action,dict(target=target,body=body,number=number,**kw),token)
        assert res.status_code==status,(action,res.text)

    def submit(details):
        response=post("auctions",dict(title="Kamera",price=100,step=10,minutes=10,
                                      category=1,details=details),seller)
        assert response.status_code==200,response.text
        sub=get(seller).json()["submissions"][0]["id"]
        response=post("admin/approve",dict(target=sub),admin)
        assert response.status_code==200,response.text
        return max(get(seller).json()["own"])

    def offer(lot,who,value,status=200,**kw):
        response=post(f"auctions/{lot}/bids",dict(amount=value,**kw),who)
        assert response.status_code==status,(response.text,status)

    f=BytesIO()
    Image.new("RGB",(30,30)).save(f,"PNG")
    pic=b64encode(f.getvalue()).decode()
    act(buyer,"profile",body="Ayşe",avatar=pic)
    act(buyer,"deposit",number=20000)
    act(admin,"deposit",number=20000)
    lot=submit(dict(photos=[pic,pic],reserve=200,buy=500))
    item=next(i for i in get(admin,"auctions").json() if i["id"]==lot)
    assert "reserve" not in item["details"] and len(item["details"]["photos"])==2
    assert get(buyer,"images/"+item["details"]["photos"][0]).headers["content-type"]=="image/jpeg"
    offer(lot,buyer,110,cap=300)
    offer(lot,admin,120)
    assert get(buyer).json()["held"]==130
    offer(lot,admin,140,cap=400)
    assert get(admin).json()["held"]==300
    assert get(buyer).json()["held"]==0
    before=get(seller).json()["balance"]
    offer(lot,buyer,500,instant=True)
    offer(lot,buyer,500,409,instant=True)
    assert get(seller).json()["balance"]==before+475
    assert get(admin).json()["held"]==0
    order=get(buyer).json()["orders"][0]["id"]
    act(buyer,"address",body="Test adresi")
    addr=get(buyer).json()["addresses"][0]["id"]
    act(admin,"destination",order,addr,status=403)
    act(buyer,"destination",order,addr)
    act(seller,"ship",order,body="Test 123")
    act(buyer,"deliver",order)
    act(buyer,"review",order,5,"Test")
    act(buyer,"message",lot,6,"Merhaba")
    act(seller,"message",lot,5,"Yanıt")
    assert not get(admin).json()["messages"]
    act(buyer,"complaint",lot,body="Test")
    act(buyer,"resolve",1,status=403)
    act(admin,"resolve",1)
    future=submit(dict(start=(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()))
    offer(future,buyer,110,409)
    reserve=submit(dict(reserve=500))
    offer(reserve,buyer,1000000,409)
    with psycopg.connect(url) as db:
        db.execute("update auctions set ends_at=now()+interval '20 seconds' where id=%s",(reserve,))
    offer(reserve,buyer,110)
    with psycopg.connect(url) as db:
        assert db.execute("select ends_at>now()+interval '60 seconds' from auctions where id=%s",(reserve,)).fetchone()[0]
        db.execute("update auctions set starts_at=now()-interval '5 minutes', ends_at=now()-interval '1 minute' where id=%s",(reserve,))
        db.execute("call sp_close_auction(%s)",(reserve,))
    assert get(buyer).json()["held"]==0 and reserve not in get(buyer).json()["won"]
    for kind,sig in [("pdf",b"%PDF"),("xlsx",b"PK")]:
        assert get(buyer,"admin/export/"+kind).status_code==403
        assert get(admin,"admin/export/"+kind).content.startswith(sig)
    print("PASS: images, proxy, wallet, instant, reserve, schedule, extension, delivery, reviews, privacy, exports")
