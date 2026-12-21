-- Kullanıcı işlemleri oturum belirtecinden bulunan kişi adına veritabanında yapılır.

-- Geçerli oturumun kullanıcısı; oturum yoksa null.
create function fn_session_user(session_token text) returns int
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select s.user_id from sessions s join users u on u.id=s.user_id
  where s.token_hash=encode(sha256(convert_to(session_token,'UTF8')),'hex')
    and s.expires_at>now() and not u.blocked
$$;

-- Giriş için tek bir e-postanın parola özeti (toplu okuma yapılamaz).
create function fn_login(login_email text) returns table(id int, password_hash text, blocked boolean)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select u.id, u.password_hash, u.blocked from users u where u.email=login_email
$$;

-- Kullanıcının yalnızca kendi gizli otomatik teklif limitleri.
create function fn_my_limits(session_token text) returns table(lot int, held int, ceiling int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select l.lot, l.held, l.ceiling from leaders l where l.buyer=fn_session_user(session_token)
$$;

create procedure sp_logout(session_token text)
language sql security definer set search_path=pg_catalog,public,pg_temp as $$
  delete from sessions where token_hash=encode(sha256(convert_to(session_token,'UTF8')),'hex')
$$;

create procedure sp_profile(session_token text, new_name text, new_phone text, new_avatar text)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid int := fn_session_user(session_token);
begin
  if uid is null then raise exception 'Önce giriş yapın.'; end if;
  if new_avatar is not null and not exists(select from photos where id=new_avatar and owner_id=uid) then
    raise exception 'Geçersiz profil fotoğrafı.';
  end if;
  update users set name=new_name, phone=new_phone, avatar=coalesce(new_avatar,avatar) where id=uid;
end $$;

-- Eski parola uygulamada doğrulanır; yeni özet yalnızca oturum sahibine yazılır.
create procedure sp_password(session_token text, new_hash text)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid int := fn_session_user(session_token);
begin
  if uid is null then raise exception 'Önce giriş yapın.'; end if;
  update users set password_hash=new_hash where id=uid;
  delete from sessions where user_id=uid
    and token_hash<>encode(sha256(convert_to(session_token,'UTF8')),'hex');
end $$;

create procedure sp_message(session_token text, lot_id int, to_user int, message text)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid int := fn_session_user(session_token); seller int; label text;
begin
  if uid is null then raise exception 'Önce giriş yapın.'; end if;
  select m.seller_id, m.title into seller, label from vw_market m where m.id=lot_id;
  if seller is null or (to_user<>seller and (uid<>seller or not exists(
      select from messages m where m.lot=lot_id and m.sender=to_user and m.recipient=uid))) then
    raise exception 'Bu görüşmeye erişemezsiniz.';
  end if;
  if not exists(select from users where id=to_user and not blocked and email is not null) then
    raise exception 'Bu hesap mesaj alamıyor.';
  end if;
  insert into messages(lot,sender,recipient,body) values(lot_id,uid,to_user,message);
  insert into notifications(user_id,body) values(to_user,label||' • Yeni mesaj');
end $$;

create procedure sp_resolve_complaint(session_token text, complaint_id int)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if not exists(select from users where id=fn_session_user(session_token) and is_admin) then
    raise exception 'Bu alan yalnızca yöneticilere açık.';
  end if;
  update complaints set resolved=true where id=complaint_id;
end $$;

-- Kargo durumu yalnızca Hazırlanıyor → Kargoda → Teslim edildi sırasıyla ilerler.
create function fn_shipping_step() returns trigger language plpgsql as $$
begin
  if new.shipping<>old.shipping and not (old.shipping='Hazırlanıyor' and new.shipping='Kargoda'
      or old.shipping='Kargoda' and new.shipping='Teslim edildi') then
    raise exception 'Kargo durumu yalnızca sırayla ilerler.';
  end if;
  return new;
end $$;

create trigger shipping_step before update on orders
for each row execute function fn_shipping_step();

-- Yetkiler: yeni rutinler yalnızca uygulamaya açık, eski doğrudan yetkiler kaldırılır.
revoke all on function fn_session_user(text), fn_login(text), fn_my_limits(text), fn_shipping_step() from public;
revoke all on procedure sp_logout(text), sp_profile(text,text,text,text), sp_password(text,text),
  sp_message(text,int,int,text), sp_resolve_complaint(text,int) from public;
grant execute on function fn_session_user(text), fn_login(text), fn_my_limits(text) to bidora_app;
grant execute on procedure sp_logout(text), sp_profile(text,text,text,text), sp_password(text,text),
  sp_message(text,int,int,text), sp_resolve_complaint(text,int) to bidora_app;

revoke select, update on users from bidora_app;
revoke select(password_hash), update(name,phone,avatar,password_hash) on users from bidora_app;
grant select(id,name,email,is_admin,blocked,avatar,phone) on users to bidora_app;

revoke select on sessions from bidora_app;
revoke select(token_hash) on sessions from bidora_app;
grant select(user_id,expires_at) on sessions to bidora_app;

revoke select on leaders from bidora_app;
revoke select(ceiling) on leaders from bidora_app;
grant select(lot,buyer,held) on leaders to bidora_app;

revoke insert on messages from bidora_app;
revoke update(resolved) on complaints from bidora_app;
