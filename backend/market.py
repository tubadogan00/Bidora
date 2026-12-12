import base64
import hashlib
import hmac
import io
import secrets
from datetime import datetime
from typing import Literal

from fastapi import HTTPException, Request, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, AwareDatetime
from psycopg.types.json import Jsonb


class Details(BaseModel):
    description: str = Field(default="",max_length=2000)
    brand: str = Field(default="",max_length=60)
    model: str = Field(default="",max_length=60)
    condition: Literal["Sıfır","İkinci el","Belirtilmedi"]="Belirtilmedi"
    photos: list[str]=Field(default_factory=list,max_length=5)
    start: AwareDatetime | None=None
    reserve: int | None=Field(default=None,gt=0,le=10**9)
    buy: int | None=Field(default=None,gt=0,le=10**9)


def photo(db,uid,value):
    try:
        if len(value)>4_000_000:
            raise ValueError()
        raw=base64.b64decode(value.split(",",1)[-1],validate=True)
        with Image.open(io.BytesIO(raw),formats=["JPEG","PNG","WEBP"]) as image:
            if image.width*image.height>16000000:
                raise ValueError()
            image.thumbnail((1500,1500))
            out=io.BytesIO()
            ImageOps.exif_transpose(image).convert("RGB").save(out,format="JPEG",quality=86)
    except (OSError,ValueError,Image.DecompressionBombError) as exc:
        raise HTTPException(422,"Geçersiz fotoğraf. JPG, PNG veya WebP seçin.") from exc
    key=secrets.token_hex(20)
    db.execute("insert into photos values(%s,%s,%s)",(key,uid,out.getvalue()))
    return key


def listing_details(db,uid,data):
    d=data.details
    if d.buy and d.buy<max(data.price+data.step,d.reserve or 0):
        raise HTTPException(422,"Satın alma fiyatı minimum teklif ve rezervden düşük olamaz.")
    if d.reserve and d.reserve<data.price:
        raise HTTPException(422,"Rezerv başlangıç fiyatından düşük olamaz.")
    result=d.model_dump(mode="json",exclude_none=True)
    result["photos"]=[photo(db,uid,v) for v in d.photos]
    return Jsonb(result)


def reminders(db):
    db.execute("""insert into notifications(user_id,body,reminder)
        select f.user_id,m.title||' • Son 5 dakika!',m.id
        from favorites f join vw_market m on m.product_id=f.product_id
        where m.start<=extract(epoch from now())*1000 and not m.closed
        and m.ends_at>now() and m.ends_at<=now()+interval '5 minutes'
        on conflict do nothing""")


def personal(db,user):
    uid=user["id"]
    def rows(q):
        return db.execute(q,{"u":uid}).fetchall()
    user.update(rows("""select u.email,u.phone,u.avatar,w.balance,
        coalesce((select sum(held) from leaders where buyer=u.id),0) as held
        from users u join wallets w on w.user_id=u.id where u.id=%(u)s""")[0])
    user["addresses"]=rows("select * from addresses where owner_id=%(u)s order by id desc")
    user["ledger"]=rows("select * from movements where user_id=%(u)s order by id desc limit 100")
    user["notices"]=rows("select * from notifications where user_id=%(u)s order by id desc limit 100")
    user["limits"]=rows("select * from leaders where buyer=%(u)s")
    user["bids"]=rows("""select auction_id,max(amount) amount from bids
        where bidder_id=%(u)s group by auction_id order by auction_id desc""")
    user["messages"]=rows("""select m.*,u.name as sender_name,r.name as recipient_name
        from messages m join users u on u.id=m.sender join users r on r.id=m.recipient
        where %(u)s in (sender,recipient) order by m.id desc limit 200""")
    user["orders"]=rows("""select o.*,b.auction_id,b.amount,b.bidder_id,p.title,p.seller_id,
        fn_commission(b.amount) commission,r.stars,r.body
        from orders o join bids b on b.id=o.winning_bid_id join auctions a on a.id=b.auction_id
        join products p on p.id=a.product_id left join reviews r on r.order_id=o.id
        where %(u)s in (b.bidder_id,p.seller_id) order by o.id desc""")


class Action(BaseModel):
    target: int=Field(default=0,ge=0,lt=2147483647)
    body: str=Field(default="",max_length=1000)
    number: int=Field(default=0,ge=0,lt=2147483647)
    phone: str=Field(default="",max_length=25)
    avatar: str=Field(default="",max_length=4000000)
    password: str=Field(default="",max_length=128)


def register(app,connect,current,require_admin,digest,token_hash):
    @app.get("/api/images/{key}")
    def image(key:str):
        with connect() as db:
            row=db.execute("select content from photos where id=%s",(key,)).fetchone()
            if not row:
                raise HTTPException(404)
            return Response(bytes(row["content"]),media_type="image/jpeg",
                            headers={"Cache-Control":"private, max-age=86400"})

    @app.get("/api/admin/export/{kind}")
    def export(kind:str,request:Request):
        from .reports import report
        with connect() as db:
            require_admin(db,request)
            sales=db.execute("select * from vw_auction_winners order by order_id desc").fetchall()
        return report(kind,sales)

    @app.post("/api/member/{action}")
    def change(action:str,data:Action,request:Request):
        with connect() as db:
            uid=current(db,request)["id"]
            target,n,body=data.target,data.number,data.body.strip()
            if action in ("address","message","complaint","review","ship","profile") and not body:
                raise HTTPException(422,"Boş bırakılamaz.")
            if action=="deposit":
                if not 1<=n<=1000000:
                    raise HTTPException(422,"1 ile 1.000.000 TL arasında bir tutar seçin.")
                db.execute("update wallets set balance=balance+%s where user_id=%s",(n,uid))
                db.execute("insert into movements(user_id,amount,label) values(%s,%s,'Sanal yükleme')",(uid,n))
            elif action=="profile":
                key=photo(db,uid,data.avatar) if data.avatar else None
                db.execute("update users set name=%s,phone=%s,avatar=coalesce(%s,avatar) where id=%s",
                           (body,data.phone,key,uid))
            elif action=="password":
                old=db.execute("select password_hash from users where id=%s",(uid,)).fetchone()["password_hash"]
                salt,expected=old.split(":")
                if not hmac.compare_digest(digest(data.body,salt),expected) or len(data.password)<8:
                    raise HTTPException(422,"Mevcut parolayı ve yeni parolanın uzunluğunu kontrol edin.")
                salt=secrets.token_hex(16)
                db.execute("update users set password_hash=%s where id=%s",(salt+":"+digest(data.password,salt),uid))
                db.execute("delete from sessions where user_id=%s and token_hash<>%s",
                           (uid,token_hash(request.cookies["session"])))
            elif action=="address":
                db.execute("insert into addresses(owner_id,body) values(%s,%s)",(uid,body))
            elif action=="remove":
                db.execute("delete from addresses where id=%s and owner_id=%s",(target,uid))
            elif action=="read":
                db.execute("update notifications set seen=true where user_id=%s and not seen",(uid,))
            elif action=="complaint":
                db.execute("insert into complaints(lot,author,body) values(%s,%s,%s)",(target,uid,body))
            elif action=="resolve":
                require_admin(db,request)
                db.execute("update complaints set resolved=true where id=%s",(target,))
            elif action=="message":
                lot=db.execute("select seller_id,title from vw_market where id=%s",(target,)).fetchone()
                if not lot or (n!=lot["seller_id"] and (uid!=lot["seller_id"] or not db.execute(
                    "select 1 from messages where lot=%s and sender=%s and recipient=%s",(target,n,uid)).fetchone())):
                    raise HTTPException(403,"Bu görüşmeye erişemezsiniz.")
                if not db.execute("select 1 from users where id=%s and not blocked and email is not null",(n,)).fetchone():
                    raise HTTPException(409,"Bu hesap mesaj alamıyor.")
                db.execute("insert into messages(lot,sender,recipient,body) values(%s,%s,%s,%s)",(target,uid,n,body))
                db.execute("insert into notifications(user_id,body) values(%s,%s)",(n,lot["title"]+" • Yeni mesaj"))
            elif action in ("ship","deliver","review","destination"):
                order=db.execute("""select o.*,p.seller_id,b.bidder_id,p.title from orders o
                    join bids b on b.id=o.winning_bid_id join auctions a on a.id=b.auction_id
                    join products p on a.product_id=p.id where o.id=%s for update of o""",(target,)).fetchone()
                if not order or uid!=order["seller_id" if action=="ship" else "bidder_id"]:
                    raise HTTPException(403,"Bu siparişe erişemezsiniz.")
                state=order["shipping"]
                if action=="destination" and state=="Hazırlanıyor":
                    address=db.execute("select body from addresses where id=%s and owner_id=%s",(n,uid)).fetchone()
                    if not address:
                        raise HTTPException(422,"Adres seçin.")
                    db.execute("update orders set destination=%s where id=%s",(address["body"],target))
                elif action=="ship" and state=="Hazırlanıyor" and order["destination"]:
                    db.execute("update orders set shipping='Kargoda',tracking=%s where id=%s",(body,target))
                elif action=="deliver" and state=="Kargoda":
                    db.execute("update orders set shipping='Teslim edildi' where id=%s",(target,))
                elif action=="review" and state=="Teslim edildi":
                    db.execute("insert into reviews(order_id,stars,body) values(%s,%s,%s)",(target,n,body))
                else:
                    raise HTTPException(409,"Sipariş durumu bu işleme uygun değil.")
                other=order["bidder_id" if action=="ship" else "seller_id"]
                db.execute("insert into notifications(user_id,body) values(%s,%s)",(other,order["title"]+" • Sipariş güncellendi."))
            else:
                raise HTTPException(404)
        return {"ok":True}
