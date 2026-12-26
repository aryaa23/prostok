begin;
update app_users set aktif=true,pin_hash=extensions.crypt('1234',extensions.gen_salt('bf')) where nama in('Arya','Rifki','Fikri');
insert into stock_ledger(item_id,location_id,qty,jenis)
 select id,'workshop_andri',5,'awal' from items where nama in('TV TCL','HDMI 32 INCH');
insert into stock_ledger(item_id,location_id,qty,jenis)
 select id,'gudang',5,'awal' from items where nama in('Kabel Power 3m','PS4 Slim Hen 9','Stik PS4 OM','Kabel Tipe C - PT');
create temp table hasil(k text,v jsonb);
do $$
declare t text; t2 text; t3 text;
begin
 t:=public.login('Arya','1234')->>'token';
 t2:=public.login('Rifki','1234')->>'token';
 t3:=public.login('Fikri','1234')->>'token';
 insert into hasil values('alias_sebelum',jsonb_build_object(
  'pt_gudang',(select stok from stock_balances where nama='Kabel Tipe C - PT' and location_id='gudang'),
  'tipe_c_andri',(select stok from stock_balances where nama='Kabel Tipe C' and location_id='workshop_andri')));
 insert into hasil values('kirim_pt',public.create_mutation(t,'kirim','Kabel Tipe C - PT',2,'workshop_andri'));
 insert into hasil values('alias_sesudah',jsonb_build_object(
  'pt_gudang',(select stok from stock_balances where nama='Kabel Tipe C - PT' and location_id='gudang'),
  'tipe_c_andri',(select stok from stock_balances where nama='Kabel Tipe C' and location_id='workshop_andri'),
  'pt_andri',(select stok from stock_balances where nama='Kabel Tipe C - PT' and location_id='workshop_andri')));
 insert into hasil values('qty2',public.create_order(t2,'q2','{"customer":"B","tanggal":"2026-12-26","workshop":"workshop_andri","paket":"32","merek_layar":"TCL","ps":"PS4 Slim Hen 9","qty":2,"addons":[{"nama":"Stik PS4 OM","qty":3}]}'));
 insert into hasil values('qty2_deductions',(select coalesce(jsonb_agg(jsonb_build_object('item',i.nama,'lokasi',d.location_id,'qty',d.qty)),'[]')
   from order_deductions d join items i on i.id=d.item_id join orders o on o.id=d.order_id where o.client_id='q2'));
 insert into hasil values('fikri_mutasi',public.create_mutation(t3,'masuk','Kabel Power 3m',1,null));
 update app_users set aktif=false where nama='Rifki';
 insert into hasil values('nonaktif_login',public.login('Rifki','1234'));
 insert into hasil values('get_stock_contoh',(public.get_stock(t)->'stok')->0);
 insert into hasil values('list_orders_contoh',(public.list_orders(t,5)->'orders')->0);
 insert into hasil values('list_mutations_contoh',(public.list_mutations(t,5)->'mutasi')->0);
 insert into hasil values('get_master_keys',to_jsonb(array(select jsonb_object_keys(public.get_master(t)))));
end $$;
select k,v from hasil;
rollback;
