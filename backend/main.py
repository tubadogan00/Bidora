import asyncio
import logging
import hashlib
import hmac
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

import psycopg
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, Request, Response
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, ConfigDict

from . import market

root = Path(__file__).resolve().parents[1]


def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row)


def close_due():
    with connect() as db:
        db.autocommit = True
        market.reminders(db)
        due=db.execute("""select id from auctions where closed_at is null
               and ends_at<=now() order by ends_at,id limit 100""").fetchall()
        for row in due:
            try:
                db.execute("call sp_close_auction(%s)", (row["id"],))
            except psycopg.Error:
                logging.exception("İlan kapanamadı %s",row["id"])


async def worker():
    while True:
        try:
            await asyncio.to_thread(close_due)
        except psycopg.Error:
            logging.exception("Kapanış işlemi başarısız")
        await asyncio.sleep(2)


@asynccontextmanager
async def lifespan(app):
    app.state.catalog_lock = asyncio.Lock()
    app.state.snapshot = None
    app.state.expires = 0
    task = asyncio.create_task(worker())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(lifespan=lifespan)


@app.exception_handler(psycopg.Error)
async def sql_error(request, exc):
    if isinstance(exc, psycopg.errors.RaiseException):
        return JSONResponse({"detail":exc.diag.message_primary},409)
    if isinstance(exc, psycopg.errors.NoDataFound):
        return JSONResponse({"detail":"İlan bulunamadı."},404)
    if isinstance(exc, psycopg.IntegrityError):
        return JSONResponse({"detail":"Kayıt bilgilerini kontrol edin."},409)
    raise exc


class Credentials(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=254)
    password: str = Field(min_length=8,max_length=128)
    name: str = Field(default="",max_length=60)


def digest(password, salt):
    return hashlib.scrypt(password.encode(),salt=salt.encode(),n=16384,r=8,p=1).hex()


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current(db, request):
    row = db.execute("""select u.id,u.name,u.is_admin from sessions s join users u on u.id=s.user_id
        where token_hash=%s and expires_at>now() and not u.blocked""",
        (token_hash(request.cookies.get("session","")),)).fetchone()
    if not row:
        raise HTTPException(401,"Önce giriş yapın.")
    return row


@app.post("/api/account/{action}")
def account(action: str, data: Credentials, response: Response):
    email = data.email.lower()
    with connect() as db:
        if action == "register":
            salt = secrets.token_hex(16)
            uid = db.execute("""insert into users(name,email,password_hash)
                values(%s,%s,%s) returning id""",
                (data.name.strip(),email,salt+":"+digest(data.password,salt))).fetchone()["id"]
        elif action == "login":
            row = db.execute("select id,password_hash,blocked from users where email=%s",(email,)).fetchone()
            salt, expected = row["password_hash"].split(":") if row else ("missing","")
            if not hmac.compare_digest(digest(data.password,salt),expected):
                raise HTTPException(401,"E-posta veya parola hatalı.")
            if row["blocked"]:
                raise HTTPException(403,"Hesabınız engellendi.")
            uid = row["id"]
        else:
            raise HTTPException(404)
        token = secrets.token_urlsafe(32)
        db.execute("delete from sessions where expires_at<=now()")
        db.execute("insert into sessions values(%s,%s,now()+interval '1 day')",(token_hash(token),uid))
    response.set_cookie("session",token,httponly=True,samesite="strict",max_age=86400)
    return {"id":uid}


@app.post("/api/logout")
def logout(request: Request,response: Response):
    with connect() as db:
        db.execute("delete from sessions where token_hash=%s",(token_hash(request.cookies.get("session","")),))
    response.delete_cookie("session")


@app.get("/api/me")
def me(request: Request):
    if not request.cookies.get("session"):
        return None
    with connect() as db:
        user = current(db,request)
        uid = (user["id"],)
        user["submissions"] = db.execute("""select id,title,status,reason from submissions
            where seller_id=%s and status<>'approved' order by id desc""",uid).fetchall()
        user["favorites"] = [r["product_id"] for r in db.execute(
            "select product_id from favorites where user_id=%s",uid)]
        user["own"] = [r["id"] for r in db.execute("""select a.id from auctions a
            join products p on p.id=a.product_id where seller_id=%s""",uid)]
        user["won"] = [r["auction_id"] for r in db.execute("""select auction_id from orders o
            join bids b on b.id=o.winning_bid_id where bidder_id=%s""",uid)]
        user["stats"] = db.execute("select sales,net from vw_seller_statistics where seller_id=%s",uid).fetchone()
        market.personal(db,user)
        return user


@app.put("/api/favorites/{product}")
def favorite(product: int, enabled: bool, request: Request):
    with connect() as db:
        uid = current(db,request)["id"]
        db.execute("insert into favorites values(%s,%s) on conflict do nothing" if enabled else
                   "delete from favorites where user_id=%s and product_id=%s",(uid,product))


class Listing(BaseModel):
    details: market.Details = Field(default_factory=market.Details)
    title: str = Field(min_length=3,max_length=90)
    category: int = Field(gt=0,lt=2147483647)
    price: int = Field(gt=0,lt=10**9)
    step: int = Field(gt=0,lt=10**9)
    minutes: int = Field(ge=1,le=43200)


@app.post("/api/auctions")
def create(data: Listing,request: Request):
    with connect() as db:
        uid=current(db,request)["id"]
        details, keys = market.listing_details(db,uid,data)
        submission = db.execute("insert into submissions(seller_id,title,category_id,price,step,minutes,details) values(%s,%s,%s,%s,%s,%s,%s) returning id",(uid,
            data.title,data.category,data.price,data.step,data.minutes,details)).fetchone()
        for position, key in enumerate(keys,1):
            db.execute("insert into submission_photos values(%s,%s,%s)",(submission["id"],position,key))


class Bid(BaseModel):
    cap: int | None = Field(default=None,gt=0,le=10**9)
    instant: bool = False
    model_config = ConfigDict(extra="forbid")
    amount: int = Field(gt=0,le=10**9)


@app.post("/api/auctions/{lot}/bids")
def place(lot: int,bid: Bid,request: Request):
    with connect() as db:
        current(db,request)
        db.execute("call sp_bid(%s,%s,%s,%s,%s)",(request.cookies["session"],lot,bid.amount,bid.cap,bid.instant))
    return {"accepted":True}


@app.get("/api/reports")
def reports():
    with connect() as db:
        return {"categories":db.execute("""select c.id,s.* from categories c
            join vw_category_statistics s using(name) order by c.id""").fetchall(),
            "sales":db.execute("select * from vw_auction_winners order by order_id desc limit 20").fetchall()}


@app.get("/api/auctions")
def catalog():
    with connect() as db:
        return db.execute("select * from vw_listings order by closed,ends_at,id").fetchall()


async def shared_catalog():
    state = app.state
    async with state.catalog_lock:
        loop = asyncio.get_running_loop()
        if loop.time() >= state.expires:
            state.snapshot = await asyncio.to_thread(catalog)
            state.expires = loop.time() + 0.6
        return state.snapshot


@app.websocket("/live")
async def live(ws: WebSocket):
    await ws.accept()
    previous = None
    try:
        while True:
            rows = await shared_catalog()
            if rows != previous:
                from fastapi.encoders import jsonable_encoder
                await ws.send_json(jsonable_encoder(rows))
                previous = rows
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=1)
            except asyncio.TimeoutError:
                pass
    except WebSocketDisconnect:
        return


def require_admin(db, request):
    actor = current(db, request)
    if not actor["is_admin"]:
        raise HTTPException(403, "Bu alan yalnızca yöneticilere açık.")
    return actor


@app.get("/admin")
def admin_page():
    from fastapi.responses import FileResponse
    return FileResponse(root / "frontend/dist/index.html")


@app.get("/api/admin")
def dashboard(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with connect() as db:
        actor = require_admin(db, request)
        return {
            "actor": actor,
            "complaints": db.execute("""select c.*,m.title from complaints c join vw_market m on m.id=c.lot order by c.id desc""").fetchall(),
            "users": db.execute("""select id,name,is_admin,blocked,email is null as demo,
                case when email is not null then left(email,1)||'***@'||split_part(email,'@',2) end as contact
                from users order by id desc""").fetchall(),
            "pending": db.execute("""select s.id,s.title,s.price,s.step,s.minutes,d.details,s.submitted_at,
                c.name as category,u.name as seller,u.blocked from submissions s join vw_submission_details d on d.id=s.id
                join categories c on c.id=s.category_id join users u on u.id=s.seller_id
                where s.status='pending' order by s.submitted_at""").fetchall(),
            "categories": db.execute("""select c.id,v.* from categories c
                join vw_category_statistics v using(name) order by c.id""").fetchall(),
            "active": db.execute("select count(*) as n from vw_active_auctions").fetchone()["n"],
            "sales": db.execute("""select * from vw_auction_winners
                order by created_at desc""").fetchall(),
            "logs": db.execute("""select l.*,u.name from audit_logs l
                join users u on u.id=l.actor_id order by l.id desc limit 100""").fetchall()
        }


class AdminAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target: int = Field(default=0,ge=0,lt=2147483647)
    detail: str = Field(default="",max_length=300)


@app.post("/api/admin/{operation}")
def manage(operation: str, data: AdminAction, request: Request):
    with connect() as db:
        require_admin(db, request)
        try:
            db.execute("call sp_admin_action(%s,%s,%s,%s)",
                       (token_hash(request.cookies["session"]),operation,data.target,data.detail.strip()))
        except psycopg.errors.UniqueViolation as exc:
            raise HTTPException(409,"Bu kategori zaten var.") from exc
    return {"ok": True}


market.register(app,connect,current,require_admin,digest,token_hash)
app.mount("/", StaticFiles(directory=root / "frontend/dist", html=True))
