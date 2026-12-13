-- Run the entire script in pgAdmin as the local database owner.
-- Read-only. The final result combines the rubric counts and consistency checks.
begin read only;
set local search_path=public,pg_catalog;
select relname,pg_size_pretty(pg_total_relation_size(oid)) as size
from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1;
select conrelid::regclass as relation,conname,pg_get_constraintdef(oid) as definition
from pg_constraint where connamespace='public'::regnamespace order by 1,2;
select routine_type,routine_name from information_schema.routines where routine_schema='public' order by 1,2;
select table_name from information_schema.views where table_schema='public' order by 1;
select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by 1,2;
select fn_highest_bid(1) as highest,fn_commission(10000) as commission,fn_mask_name('Tuba') as masked;
set local role bidora_report;
select current_user,has_table_privilege('users','select') as raw_users,
 has_table_privilege('vw_bid_history','select') as masked_bids;
select * from vw_bid_history order by placed_at desc limit 10;
reset role;
with relations as (
 select relkind from pg_class where relnamespace='public'::regnamespace
), routines as (
 select prokind from pg_proc where pronamespace='public'::regnamespace
), constraints_used as (
 select contype from pg_constraint where connamespace='public'::regnamespace and contype in ('p','f','c','u')
), checks(label,actual,minimum) as (values
 ('Tablo',(select count(*) from relations where relkind='r'),6),
 ('Kısıt',(select count(*) from constraints_used),5),
 ('Kısıt türü',(select count(distinct contype) from constraints_used),3),
 ('Prosedür',(select count(*) from routines where prokind='p'),2),
 ('Görünüm',(select count(*) from relations where relkind='v'),5),
 ('Fonksiyon',(select count(*) from routines where prokind='f'),2),
 ('İndeks',(select count(*) from relations where relkind='i'),1),
 ('Rapor rolü sadece maskeli teklifleri okur',
    (has_table_privilege('bidora_report','vw_bid_history','select') and not has_table_privilege('bidora_report','users','select')
    and not has_table_privilege('bidora_report','bids','select'))::int,1),
 ('Uygulama doğrudan teklif yazamaz',(not has_table_privilege('bidora_app','bids','insert'))::int,1),
 ('Uygulama bakiyeyi doğrudan değiştiremez',(not has_column_privilege('bidora_app','wallets','balance','update'))::int,1),
 ('Fazla bloke yok',(not exists(select from wallets w where w.balance < (select sum(held) from leaders where buyer=w.user_id)))::int,1),
 ('Tekrarlı satış yok',(not exists(select auction_id from vw_auction_winners group by auction_id having count(*)>1))::int,1),
 ('Tüm satışlar en yüksek teklife ait',(not exists(select from vw_auction_winners where amount<>fn_highest_bid(auction_id)))::int,1),
 ('Cüzdan hareketleri dengede',(not exists(select from wallets w where w.balance is distinct from
    (select sum(amount) from movements where user_id=w.user_id)))::int,1)
)
select label,actual,minimum,actual>=minimum as passed from checks;
rollback;
