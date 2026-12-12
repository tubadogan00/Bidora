-- Additional demo listings owned by the original demo seller.
do $$
declare item record;
begin
  perform pg_advisory_xact_lock(417612);
  for item in select * from (values
    ('Kablosuz Kulak Üstü Kulaklık',1,3200,100,480),
    ('Klasik Spor Otomobil Maketi',2,1450,50,840),
    ('Sunburst Elektro Gitar',3,7800,250,1620),
    ('Mini Kameralı Drone',1,9200,300,2040),
    ('Roma Rakamlı Cep Saati',2,2600,100,3120),
    ('Retro Bluetooth Hoparlör',3,3900,150,3660),
    ('Taşınabilir Oyun Konsolu',1,8500,250,4680),
    ('Pirinç Ayaklı Dünya Küresi',2,1950,50,5340),
    ('25 Tuşlu MIDI Klavye',3,2800,100,5880)
  ) as items(title,category,price,step,minutes)
  loop
    if not exists(select 1 from products p where p.seller_id=3 and p.title=item.title) then
      call sp_create_auction(3,item.title,item.category,item.price,item.step,item.minutes);
    end if;
  end loop;
end $$;
