-- pgAdmin / Query Tool / postgres
select table_name,table_type from information_schema.tables
where table_schema='public' order by table_type,table_name;
select routine_name,routine_type from information_schema.routines where routine_schema='public';
select table_name,constraint_type,count(*) from information_schema.table_constraints
where table_schema='public' group by 1,2 order by 1,2;
select tablename,indexname,indexdef from pg_indexes where schemaname='public';
select fn_highest_bid(1),fn_commission(10000),fn_mask_name('Tuba');
select * from vw_active_auctions;
select * from vw_auction_winners;
select * from vw_category_statistics;
select * from vw_seller_statistics;
begin;
set local role bidora_report;
select current_user,has_table_privilege('users','SELECT') as raw_users,
 has_table_privilege('vw_bid_history','SELECT') as masked_history;
select * from vw_bid_history order by placed_at desc limit 10;
rollback;
