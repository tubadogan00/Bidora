import os
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

base = Path(__file__).resolve().parents[1]


def migrate(url):
    password = (base / ".app-password").read_text().strip()
    with psycopg.connect(url) as db:
        db.execute("select pg_advisory_xact_lock(417612)")
        for role, flags in [("bidora_app", "login"), ("bidora_report", "nologin")]:
            if not db.execute("select 1 from pg_roles where rolname=%s", (role,)).fetchone():
                db.execute(f"create role {role} {flags}")
                if role == "bidora_app":
                    db.execute(sql.SQL("alter role bidora_app password {}").format(sql.Literal(password)))
        if not db.execute("select to_regclass('public.auctions')").fetchone()[0]:
            db.execute((base / "database/demo.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regclass('public.orders')").fetchone()[0]:
            db.execute((base / "database/upgrade.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regclass('public.submissions')").fetchone()[0]:
            db.execute((base / "database/admin.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regclass('public.wallets')").fetchone()[0]:
            db.execute((base / "database/market.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regclass('public.vw_listings')").fetchone()[0]:
            db.execute((base / "database/final.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regprocedure('public.fn_review_delivered()')").fetchone()[0]:
            db.execute((base / "database/review.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regprocedure('public.sp_bid(text,int,int,int,boolean)')").fetchone()[0]:
            db.execute((base / "database/bid.sql").read_text("utf-8-sig"))
        if not db.execute("select to_regprocedure('public.fn_session_user(text)')").fetchone()[0]:
            db.execute((base / "database/member.sql").read_text("utf-8-sig"))
    return make_conninfo(url,user="bidora_app",password=password)


if __name__ == "__main__":
    with psycopg.connect(migrate(os.environ["DATABASE_URL"])) as db:
        db.execute("select * from vw_active_auctions limit 1")
    with psycopg.connect(os.environ["DATABASE_URL"]) as db:
        db.execute((base / "database/collection.sql").read_text("utf-8-sig"))
