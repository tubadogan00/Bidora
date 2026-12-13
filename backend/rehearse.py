"""One-off, isolated classroom demo. No existing database is reused or removed."""
import os
import secrets
from uuid import uuid4

import psycopg
import uvicorn
from psycopg.conninfo import make_conninfo

from .migrate import migrate, base
from .main import digest


def seed(owner):
    password = secrets.token_urlsafe(12)
    with psycopg.connect(owner) as db:
        db.execute((base / "database/collection.sql").read_text("utf-8-sig"))
        for uid, email in [(1,"alici"), (2,"rakip"), (3,"satici")]:
            salt = secrets.token_hex(16)
            db.execute("update users set email=%s,password_hash=%s where id=%s",
                       (email+"@demo.test",salt+":"+digest(password,salt),uid))
        salt = secrets.token_hex(16)
        db.execute("""insert into users(name,email,password_hash,is_admin)
            values('Yönetici','admin@demo.test',%s,true)""",(salt+":"+digest(password,salt),))
        db.execute("call sp_place_bid(1,1,5250)")
        db.execute("call sp_place_bid(1,2,5500)")
        db.execute("""insert into submissions(seller_id,title,category_id,price,step,minutes,details)
                   values(3,'Stüdyo mikrofonu',3,1200,50,2,'{"buy":1800,"reserve":1350,"condition":"Sıfır"}')""")
    return password


def run():
    owner = os.environ["DATABASE_URL"]
    name = "bidora_demo_" + uuid4().hex
    url = make_conninfo(owner,dbname=name)
    with psycopg.connect(owner,autocommit=True) as admin:
        admin.execute(f"create database {name}")
        try:
            os.environ["DATABASE_URL"] = migrate(url)
            password = seed(url)
            print("http://localhost:8010    http://localhost:8010/admin")
            print("alici@demo.test | rakip@demo.test | satici@demo.test | admin@demo.test")
            print("Tek oturumluk demo parolasi:",password,flush=True)
            uvicorn.run("backend.main:app",host="127.0.0.1",port=8010,access_log=False)
        finally:
            admin.execute(f"drop database {name}")


if __name__ == "__main__":
    run()
