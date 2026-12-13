import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
from fastapi.testclient import TestClient
import psycopg
from psycopg.conninfo import make_conninfo
from backend.main import app, connect, close_due
from backend.migrate import migrate

name = "test_" + uuid4().hex
owner = os.environ["DATABASE_URL"]
url = make_conninfo(owner,dbname=name)
with psycopg.connect(owner,autocommit=True) as admin:
    admin.execute(f"create database {name}")
    try:
        os.environ["DATABASE_URL"] = migrate(url)
        migrate(url)
        with connect() as db:
            assert not db.execute("select has_table_privilege('bids','INSERT') as ok").fetchone()["ok"]
        with psycopg.connect(url) as db:
            db.execute("set role bidora_report")
            assert not db.execute("select has_table_privilege('users','SELECT')").fetchone()[0]
            assert db.execute("select count(*) from vw_active_auctions").fetchone()[0]==3
        with TestClient(app) as client:
            def post(path,body,cookie=""):
                return client.post("/api/"+path,json=body,headers={"cookie":"session="+cookie})
            path = "auctions/1/bids"
            assert post(path,{"amount":5250}).status_code == 401
            tokens=[]
            for person in ["Deniz","Ayse","Ece"]:
                body=dict(name=person,email=person+"@test.local",password="test-pass")
                assert post("account/register",body).status_code==200
                tokens.append(post("account/login",body).cookies["session"])
            assert post("auctions",dict(title="Yeni ürün",category=1,price=100,step=10,minutes=1),tokens[2]).status_code==200
            assert post("admin/approve",{"target":1},tokens[2]).status_code==403
            assert post("auctions/4/bids",{"amount":110},tokens[0]).status_code==404
            with psycopg.connect(url) as db:
                db.execute("update users set is_admin=true where email='deniz@test.local'")
            def manage(op,target=0,detail=""):
                return post("admin/"+op,dict(target=target,detail=detail),tokens[0]).status_code
            assert manage("approve",1)==200
            assert manage("approve",1)==409
            assert post("auctions",dict(title="Ret testi",category=2,price=10,step=1,minutes=2),tokens[2]).status_code==200
            assert manage("reject",2)==409
            assert manage("reject",2,"Açıklama eksik")==200
            assert client.get("/api/me").json()["submissions"][0]["reason"]=="Açıklama eksik"
            assert manage("add",0,"Sanat")==200
            assert manage("rename",4,"Antika")==200
            assert manage("block",4)==409
            assert manage("block",6)==200
            assert client.get("/api/me").status_code==401
            assert post("account/login",body).status_code==403
            assert manage("unblock",6)==200
            tokens[2]=post("account/login",body).cookies["session"]
            assert client.get("/api/admin").status_code==403
            dashboard=client.get("/api/admin",headers={"cookie":"session="+tokens[0]}).json()
            assert len(dashboard["logs"])==6 and not dashboard["pending"]
            assert dashboard["categories"][-1]["name"]=="Antika"
            print("PASS: admin permissions, moderation, categories, blocking, audit triggers")
            assert post("auctions/4/bids",{"amount":110},tokens[2]).status_code==409
            assert post(path,{"amount":5250,"buyer":1},tokens[0]).status_code==422
            with client.websocket_connect("/live") as a,client.websocket_connect("/live") as b:
                assert a.receive_json()==b.receive_json()
                with ThreadPoolExecutor(2) as pool:
                    assert sorted(pool.map(lambda t:post(path,{"amount":5250},t).status_code,tokens[:2]))==[200,409]
                rows=a.receive_json()
                assert rows==b.receive_json()
                assert "***" in next(x for x in rows if x["id"]==1)["history"][0]["bidder"]
            with psycopg.connect(url) as db:
                db.execute("""update auctions set starts_at=now()-interval '1 hour',
                    ends_at=now()-interval '1 minute' where id in (1,4)""")
            close_due()
            close_due()
            assert post(path,{"amount":5500},tokens[1]).status_code==409
            sales=client.get("/api/reports").json()["sales"]
            assert len(sales)==1 and sales[0]["commission"]==262.5
            assert client.get("/api/me").status_code==200
            assert client.put("/api/favorites/1?enabled=true").status_code==200
            assert client.get("/api/me").json()["favorites"]==[1]

            from backend.test_market import verify
            verify(client,tokens,url,post)
            assert client.post("/api/logout").status_code==200
            print("PASS: roles, auth, listings, concurrency, sockets, masking, orders, commission, favorites")
        from backend.migrate import base
        with psycopg.connect(url,autocommit=True) as db:
            results = db.execute((base/"database/evidence.sql").read_text("utf-8-sig"))
            counts = []
            while True:
                if results.description and results.description[-1].name=="passed":
                    counts=results.fetchall()
                if not results.nextset():
                    break
            assert len(counts)>=14 and all(row[-1] for row in counts),counts
            print("PASS: rubric", [row[1] for row in counts[:7]])
            assert db.execute("select count(*) from submission_photos").fetchone()[0]==2
            assert db.execute("select opening_price from auctions where id=1").fetchone()[0]==5000
            assert db.execute("select count(*) from orders where shipping='Teslim edildi'").fetchone()[0]==1
            for query in ["update auctions set opening_price=1 where id=1",
                          "update orders set shipping='invalid'",
                          "insert into orders(winning_bid_id) select winning_bid_id from orders limit 1"]:
                try:
                    db.execute(query)
                except (psycopg.IntegrityError,psycopg.errors.RaiseException):
                    continue
                raise AssertionError(query)
            print("PASS: price, order, shipping and gallery constraints")
    finally:
        admin.execute(f"drop database {name}")
