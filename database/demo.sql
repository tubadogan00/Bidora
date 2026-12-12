create table users(id int primary key, name text not null);
create table categories(id int primary key, name text unique not null);
create table products(
 id int primary key, title text not null, category_id int references categories not null,
 seller_id int references users not null
);
create table auctions(
 id int primary key, product_id int references products not null,
 price int not null check(price>0), step int not null check(step>0),
 starts_at timestamptz default now() not null, ends_at timestamptz not null,
 check(ends_at>starts_at)
);
create table bids(
 id bigint generated always as identity primary key,
 auction_id int references auctions not null, bidder_id int references users not null,
 amount int not null check(amount>0), placed_at timestamptz default clock_timestamp() not null,
 unique(auction_id,amount)
);
create table favorites(
 user_id int references users, product_id int references products,
 primary key(user_id,product_id)
);
create view vw_bid_history as
 select auction_id,left(name,1)||'***'||right(name,1) as bidder,amount,placed_at
 from bids join users on bidder_id=users.id;

create procedure sp_place_bid(lot int, buyer int, offer int) language plpgsql as $$
declare a auctions;
begin
 select * into strict a from auctions where id=lot for update;
 if clock_timestamp() < a.starts_at or clock_timestamp() >= a.ends_at then
    raise exception 'Açık artırma aktif değil.';
 end if;
 if exists(select from products where id=a.product_id and seller_id=buyer) then
    raise exception 'Kendi ürününüze teklif veremezsiniz.';
 end if;
 if offer < a.price+a.step then
    raise exception 'Fiyat değişti. Minimum teklifi kontrol edin.';
 end if;
 insert into bids(auction_id,bidder_id,amount) values(lot,buyer,offer);
 update auctions set price=offer where id=lot;
end $$;

insert into users values(1,'Tuba'),(2,'Ahmet'),(3,'Mehmet');
insert into categories values(1,'Teknoloji'),(2,'Koleksiyon'),(3,'Müzik');
insert into products values(1,'Canon EOS 250D',1,3),(2,'Seiko 5 Automatic',2,3),(3,'Audio-Technica LP60X',3,3);
insert into auctions(id,product_id,price,step,ends_at) values
 (1,1,5000,250,now()+interval '24 hours'),
 (2,2,12500,500,now()+interval '48 hours'),
 (3,3,4500,100,now()+interval '72 hours');
