-- Değerlendirme yalnızca teslim edilmiş siparişe yazılabilir.
create function fn_review_delivered() returns trigger language plpgsql as $$
begin
  if not exists(select from orders where id=new.order_id and shipping='Teslim edildi') then
    raise exception 'Yalnızca teslim edilen sipariş değerlendirilebilir.';
  end if;
  return new;
end $$;

create trigger review_delivered before insert on reviews
for each row execute function fn_review_delivered();

revoke all on function fn_review_delivered() from public;
