alter table submissions add column details jsonb not null default '{}',
 add column auction_id int unique references auctions;
grant insert(details) on submissions to bidora_app;
alter table users add column avatar text, add column phone text;
grant update(name,phone,avatar,password_hash) on users to bidora_app;
create table addresses(id serial primary key,owner_id int not null references users, body text not null);
create table photos(id text primary key, owner_id int not null references users, content bytea not null);
create table wallets(user_id int primary key references users, balance numeric(18,2) not null default 10000 check(balance>=0));
create table movements(id serial primary key, user_id int not null references users,
 amount numeric(18,2) not null, label text not null, created timestamptz default now());
create table notifications(id serial primary key,user_id int not null references users, body text not null,
 created timestamptz default now(), seen boolean default false, reminder int references auctions,unique(user_id,reminder));
create table messages(id serial primary key,lot int not null references auctions,sender int not null references users,
 recipient int not null references users,body text not null,created timestamptz default now(),check(sender<>recipient));
create table complaints(id serial primary key,lot int not null references auctions,author int not null references users,
 body text not null,created timestamptz default now(),resolved boolean default false);
alter table orders add column shipping text not null default 'Hazırlanıyor',add column tracking text,
 add column destination text;
create table reviews(order_id bigint primary key references orders,stars int not null check(stars between 1 and 5),
 body text not null,created timestamptz default now());
create table leaders(lot int primary key references auctions, buyer int not null references users,
 held int not null check(held>0), ceiling int not null check(ceiling>=held));
create index leader_buyer on leaders(buyer);
create index notices_by_owner on notifications(user_id,id desc);
create index movement_user on movements(user_id,id desc);
create index bids_by_user on bids(bidder_id,auction_id);

insert into leaders select distinct on (a.id) a.id,b.bidder_id,b.amount,b.amount
 from auctions a join bids b on a.id=b.auction_id where a.closed_at is null order by a.id,b.amount desc;
insert into wallets select u.id,greatest(10000,coalesce(sum(l.held),0)) from users u left join leaders l on l.buyer=u.id group by u.id;
insert into movements(user_id,amount,label) select user_id,balance,'Sanal başlangıç bakiyesi' from wallets;
create function create_wallet() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 insert into wallets(user_id) values(new.id);
 insert into movements(user_id,amount,label) values(new.id,10000,'Sanal başlangıç bakiyesi');
 return new;
end $$;
create trigger new_wallet after insert on users for each row execute function create_wallet();

create function publish_details() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare scheduled timestamptz;
begin
 if new.status='approved' then
   -- sp_admin_action creates the auction in this session before updating its submission.
   new.auction_id:=currval(pg_get_serial_sequence('auctions','id'));
   scheduled:=greatest(now(),(new.details->>'start')::timestamptz);
   update auctions set starts_at=scheduled,ends_at=scheduled+make_interval(mins=>new.minutes) where id=new.auction_id;
 end if;
 insert into notifications(user_id,body) values(new.seller_id,new.title||
    case when new.status='approved' then ' • İlanınız onaylandı.' else ' • Reddedildi: '||new.reason end);
 return new;
end $$;
create trigger publish before update of status on submissions for each row execute function publish_details();

create view vw_market as
select a.id,p.id product_id,p.title,c.name category,a.price,a.step,a.ends_at,
 (extract(epoch from a.ends_at)*1000)::bigint deadline,(extract(epoch from a.starts_at)*1000)::bigint as start,
 a.closed_at is not null closed, p.seller_id,fn_mask_name(u.name) seller,u.avatar,
 (select count(*) from bids where auction_id=a.id) total,
 (select json_agg(h order by amount desc) from
 (select bidder,amount,placed_at from vw_bid_history where auction_id=a.id order by amount desc limit 100) h) history,
 coalesce(s.details-'reserve','{}') details,
 coalesce((s.details->>'reserve')::int,0)<=a.price reserve_met,
 exists(select from vw_auction_winners w where w.auction_id=a.id) sold,
 (select json_agg(json_build_object('stars',r.stars,'body',r.body) order by r.created desc)
 from reviews r join vw_auction_winners w on w.order_id=r.order_id join auctions a2 on a2.id=w.auction_id
 join products p2 on p2.id=a2.product_id where p2.seller_id=p.seller_id) reviews
from auctions a join products p on p.id=a.product_id join users u on u.id=p.seller_id
join categories c on c.id=p.category_id left join submissions s on s.auction_id=a.id;

create or replace procedure sp_close_auction(lot int)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare a auctions; l leaders; seller int; label text; reserve_price int; net numeric;
begin
 select * into strict a from auctions where id=lot for update;
 if a.closed_at is not null or a.ends_at>clock_timestamp() then return; end if;
 select * into l from leaders where leaders.lot=a.id;
 select seller_id,title into seller,label from products where id=a.product_id;
 select (details->>'reserve')::int into reserve_price from submissions where auction_id=a.id;
 if l.buyer is not null and l.held>=coalesce(reserve_price,0) then
   perform 1 from wallets where user_id in (seller,l.buyer) order by user_id for update;
   net:=l.held-fn_commission(l.held);
   insert into orders(winning_bid_id) select id from bids where auction_id=a.id and amount=l.held;
   update wallets set balance=balance-l.held where user_id=l.buyer;
   update wallets set balance=balance+net where user_id=seller;
   insert into movements(user_id,amount,label) values(l.buyer,-l.held,'Alış • '||label),(seller,net,'Net satış • '||label);
   insert into notifications(user_id,body) values(l.buyer,label||' • Kazandınız! Siparişinize adres ekleyin.'),(seller,label||' • Satıldı. Net gelir '||net||' TL');
 elsif l.buyer is not null then
   insert into notifications(user_id,body) values(l.buyer,label||' • Rezerv karşılanmadı. Bloke kaldırıldı.'),(seller,label||' • Rezerv karşılanmadı.');
 end if;
 delete from leaders where leaders.lot=a.id;
 update auctions set closed_at=clock_timestamp() where id=a.id;
end $$;

create procedure sp_offer(lot_id int, uid int, offer int, cap int, instant boolean)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare a auctions; l leaders; title_ text; seller int; buy int; avail numeric;
 winner int; final_price int; max_bid int; counter int; previous_max int;
begin
 select * into strict a from auctions where id=lot_id for update;
 select p.title,p.seller_id into title_,seller from products p where id=a.product_id;
 if seller=uid or exists(select from users where id=uid and blocked) then raise exception 'Bu işlem yapılamıyor.'; end if;
 select (details->>'buy')::int into buy from submissions where auction_id=a.id;
 select * into l from leaders where lot=a.id;
 perform 1 from wallets where user_id in(uid,l.buyer,seller) order by user_id for update;
 if a.closed_at is not null or clock_timestamp() not between a.starts_at and a.ends_at then raise exception 'İlan aktif değil.'; end if;
 if instant then
   if buy is null or offer<>buy or buy<=a.price then raise exception 'Satın alma fiyatı geçersiz.'; end if;
   cap:=buy;
 elsif offer<a.price+a.step or offer>=buy or cap>=buy then
   raise exception 'Minimum artışı ve hemen satın al sınırını kontrol edin.';
 end if;
 cap:=coalesce(cap,offer);
 if cap<offer or cap>1000000000 then raise exception 'Otomatik teklif limiti geçersiz.'; end if;
 select balance-coalesce((select sum(held) from leaders where buyer=uid and lot<>a.id),0) into avail from wallets where user_id=uid;
 if cap>avail then raise exception 'Kullanılabilir bakiye yetersiz. Cüzdanınıza sanal bakiye ekleyin.'; end if;
 winner:=uid; final_price:=offer; max_bid:=cap;
 if not instant and l.buyer<>uid and l.ceiling>=offer+a.step and not exists(select from users where id=l.buyer and blocked) then
   select least(l.ceiling,floor(balance-coalesce((select sum(held) from leaders where buyer=l.buyer and lot<>a.id),0)))::int
    into previous_max from wallets where user_id=l.buyer;
   -- Resolve alternating full-step proxy offers without an unbounded loop.
   if previous_max>=offer+a.step then
     counter:=offer+a.step+((previous_max-offer-a.step)/(2*a.step))*(2*a.step);
     final_price:=offer+((cap-offer)/(2*a.step))*(2*a.step);
     if counter>final_price then
       counter:=final_price+a.step; winner:=l.buyer; max_bid:=l.ceiling;
       insert into bids(auction_id,bidder_id,amount) values(a.id,uid,final_price);
       final_price:=counter;
     else
       insert into bids(auction_id,bidder_id,amount) values(a.id,l.buyer,counter);
       final_price:=counter+a.step;
     end if;
   end if;
 end if;
 insert into bids(auction_id,bidder_id,amount) values(a.id,winner,final_price);
 insert into leaders values(a.id,winner,final_price,max_bid)
 on conflict(lot) do update set buyer=excluded.buyer,held=excluded.held,ceiling=excluded.ceiling;
 if l.buyer<>winner or winner<>uid then
   insert into notifications(user_id,body) values(case when winner=uid then l.buyer else uid end,title_||' • Teklifiniz geçildi.');
 end if;
 update auctions set price=final_price,ends_at=case when instant then clock_timestamp()
  when ends_at-clock_timestamp()<=interval '30 seconds' then ends_at+interval '1 minute' else ends_at end where id=a.id;
 if instant then call sp_close_auction(a.id); end if;
end $$;

create or replace procedure sp_place_bid(lot int,buyer int,offer int)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin call sp_offer(lot,buyer,offer,null,false); end $$;
revoke execute on procedure sp_offer(int,int,int,int,boolean) from public;
grant execute on procedure sp_offer(int,int,int,int,boolean) to bidora_app;
grant select on vw_market,leaders,wallets to bidora_app;
grant select,insert on photos,addresses,messages,complaints,reviews,notifications,movements to bidora_app;
grant update(balance) on wallets to bidora_app;
grant update(seen) on notifications to bidora_app;
grant update(resolved) on complaints to bidora_app;
grant update(shipping,tracking,destination) on orders to bidora_app;
grant delete on addresses to bidora_app;
grant usage on sequence addresses_id_seq,movements_id_seq,notifications_id_seq,messages_id_seq,complaints_id_seq to bidora_app;
grant select(title) on products to bidora_app;
