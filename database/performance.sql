-- Synthetic rows in a temporary table only. Run the entire file.
begin;
create temporary table perf_auctions (like public.auctions) on commit drop;
insert into perf_auctions(id, product_id, price, step, starts_at, ends_at, closed_at)
select i,1,500,10,now()-interval '1 day',
 now()+case when i%10=0 then i else -i end *interval '1 second',
 case when i%10<>0 then now() end
from generate_series(1,50000) i;
analyze perf_auctions;
explain (analyze,buffers)
select id,ends_at from perf_auctions where closed_at is null and ends_at>now()
order by ends_at,id limit 20;
create index perf_deadline on perf_auctions(ends_at,id) where closed_at is null;
analyze perf_auctions;
explain (analyze,buffers)
select id,ends_at from perf_auctions where closed_at is null and ends_at>now()
order by ends_at,id limit 20;
rollback;
