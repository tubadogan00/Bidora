-- Teklif veren kullanıcı oturum belirtecinden veritabanında bulunur.
create procedure sp_bid(session_token text, lot_id int, offer int, cap int, instant boolean)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid int;
begin
  select s.user_id into uid from sessions s join users u on u.id=s.user_id
  where s.token_hash=encode(sha256(convert_to(session_token,'UTF8')),'hex')
    and s.expires_at>now() and not u.blocked;
  if uid is null then raise exception 'Önce giriş yapın.'; end if;
  call sp_offer(lot_id, uid, offer, cap, instant);
end $$;

revoke execute on procedure sp_bid(text,int,int,int,boolean) from public;
grant execute on procedure sp_bid(text,int,int,int,boolean) to bidora_app;
revoke execute on procedure sp_offer(int,int,int,int,boolean), sp_place_bid(int,int,int) from bidora_app;
