-- Preserve catalog data while moving image membership into a keyed relation.
create table submission_photos (
    submission_id int references submissions(id) on delete cascade,
    position smallint check (position between 1 and 5),
    photo_id text not null references photos(id),
    primary key(submission_id,position),
    unique(submission_id,photo_id)
);
insert into submission_photos
select s.id,i.ord,i.key from submissions s
cross join lateral jsonb_array_elements_text(s.details->'photos') with ordinality i(key,ord);
update submissions set details=details-'photos' where details ? 'photos';
alter table submissions add constraint no_photo_array check(not(details ? 'photos')),
 add constraint valid_reserve check((details->>'reserve')::int between price and 1000000000),
 add constraint valid_buy check((details->>'buy')::int between greatest(price+step,(details->>'reserve')::int) and 1000000000);
alter table users add constraint avatar_photo foreign key(avatar) references photos(id);
alter table orders add constraint shipping_status check(shipping in ('Hazırlanıyor','Kargoda','Teslim edildi')),
 add constraint shipping_details check(shipping='Hazırlanıyor' or
    (coalesce(length(trim(destination)),0)>0 and coalesce(length(trim(tracking)),0)>0));
alter table bids add constraint bid_reference unique(auction_id,bidder_id,amount);
alter table leaders add constraint hold_matches_bid foreign key(lot,buyer,held)
 references bids(auction_id,bidder_id,amount);
create index ix_messages_inbox on messages(recipient,id desc);
create index ix_messages_sent on messages(sender,id desc);
create index ix_favorite_product on favorites(product_id,user_id);
create index ix_auction_product_status on auctions(product_id,closed_at);

create view vw_submission_details as
select s.id, s.details || jsonb_build_object('photos', coalesce(
 (select jsonb_agg(p.photo_id order by p.position) from submission_photos p where p.submission_id=s.id),'[]'::jsonb)) as details
from submissions s;

create function validate_submission_photo() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if not exists(select from submissions s join photos p on p.owner_id=s.seller_id
    where s.id=new.submission_id and s.status='pending' and p.id=new.photo_id) then
    raise exception 'Fotoğraf bu başvuruya ait değil.';
 end if;
 return new;
end $$;
create trigger check_submission_photo before insert or update on submission_photos
 for each row execute function validate_submission_photo();

-- Keeping the known opening value separate avoids rewriting legacy bid history.
alter table auctions add column opening_price int check(opening_price>0 and opening_price<=price);
update auctions a set opening_price=s.price from submissions s where s.auction_id=a.id;
update auctions a set opening_price=price where opening_price is null and
 not exists(select from bids b where b.auction_id=a.id);
update auctions a set opening_price=v.amount
from products p join (values
  ('Canon EOS 250D',5000),('Seiko 5 Automatic',12500),('Audio-Technica LP60X',4500),
  ('Kablosuz Kulak Üstü Kulaklık',3200),('Klasik Spor Otomobil Maketi',1450),
  ('Sunburst Elektro Gitar',7800),('Mini Kameralı Drone',9200),('Roma Rakamlı Cep Saati',2600),
  ('Retro Bluetooth Hoparlör',3900),('Taşınabilir Oyun Konsolu',8500),
  ('Pirinç Ayaklı Dünya Küresi',1950),('25 Tuşlu MIDI Klavye',2800)
) v(title,amount) on p.title=v.title
where a.product_id=p.id and p.seller_id=3 and a.opening_price is null and a.price>=v.amount;
create function keep_opening_price() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' then new.opening_price:=new.price;
 elsif old.opening_price is distinct from new.opening_price then raise exception 'Başlangıç tutarı değiştirilemez.';
 end if;
 return new;
end $$;
create trigger auction_opening before insert or update of opening_price on auctions
 for each row execute function keep_opening_price();

-- A sale can reference only the unique highest bid, once per auction.
create function validate_winner() returns trigger language plpgsql
security definer set search_path=pg_catalog,public,pg_temp as $$
declare lot_id int; winner_amount int;
begin
 select auction_id,amount into strict lot_id,winner_amount from bids where id=new.winning_bid_id;
 perform 1 from auctions where id=lot_id and ends_at<=clock_timestamp() and closed_at is null for update;
 if not found or winner_amount<>fn_highest_bid(lot_id) or
    exists(select from submissions where auction_id=lot_id and (details->>'reserve')::int>winner_amount)
    or exists(select from orders o join bids b on b.id=o.winning_bid_id where b.auction_id=lot_id) then
    raise exception 'Kazanan teklif geçersiz.';
 end if;
 return new;
end $$;
create trigger order_winner before insert or update of winning_bid_id on orders
 for each row execute function validate_winner();

create procedure sp_top_up(uid int, credit int) language plpgsql
security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if credit is null or credit not between 1 and 1000000 then raise exception 'Yükleme tutarı geçersiz.'; end if;
 update wallets set balance=balance+credit where user_id=uid;
 insert into movements(user_id,amount,label) values(uid,credit,'Sanal yükleme');
end $$;
revoke execute on procedure sp_top_up(int,int) from public;
grant execute on procedure sp_top_up(int,int) to bidora_app;
revoke update(balance) on wallets from bidora_app;
revoke insert on movements from bidora_app;
grant select on vw_submission_details to bidora_app;
grant insert on submission_photos to bidora_app;
grant select(opening_price) on auctions to bidora_app;

create view vw_listings as
select m.id,m.product_id,m.title,m.category,m.price,m.step,m.ends_at,m.deadline,m.start,
       m.closed,m.seller_id,m.seller,m.avatar,m.total,m.history,
       coalesce(d.details-'reserve',m.details) as details,m.reserve_met,m.sold,m.reviews,a.opening_price, (u.email is not null and not u.blocked) as can_message
from vw_market m join auctions a on a.id=m.id join users u on u.id=m.seller_id
left join submissions s on s.auction_id=m.id
left join vw_submission_details d on d.id=s.id;
grant select on vw_listings to bidora_app;
grant select(starts_at) on auctions to bidora_app;
