begin;
update app_users set aktif=true,pin_hash=extensions.crypt('1234',extensions.gen_salt('bf')) where nama in('Arya','Fikri');
insert into stock_ledger(item_id,location_id,qty,jenis)
 select id,'workshop_andri',5,'awal' from items where nama in('TV TCL','HDMI 32 INCH','Monitor 25 Inch 120Hz MSI','HDMI 25 INCH','Monitor 27 Inch 144Hz MSI','Monitor 27 Inch 200Hz MSI','Timer');
insert into stock_ledger(item_id,location_id,qty,jenis)
 select id,'gudang',5,'awal' from items where nama in('Kabel Power 3m','PS4 Slim Hen 9','Stik PS4 OM','Tas PlayBox');
create temp table hasil(k text,v jsonb);
do $$
declare t text;
begin
 t:=public.login('Arya','1234')->>'token';
 insert into hasil values('login_ok',to_jsonb(t is not null));
 insert into hasil values('order32',public.create_order(t,'t32','{"customer":"A","tanggal":"2026-12-26","workshop":"workshop_andri","paket":"32","merek_layar":"TCL","ps":"PS4 Slim Hen 9","qty":1,"addons":[{"nama":"Stik PS4 OM","qty":2},{"nama":"Timer","qty":1}]}'));
 insert into hasil values('duplikat',public.create_order(t,'t32','{"customer":"A","tanggal":"2026-12-26","workshop":"workshop_andri","paket":"32","merek_layar":"TCL","ps":"PS4 Slim Hen 9","qty":1,"addons":[{"nama":"Stik PS4 OM","qty":2},{"nama":"Timer","qty":1}]}'));
 insert into hasil values('konflik',public.create_order(t,'t32','{"workshop":"workshop_andri","paket":"25","merek_layar":"MSI","qty":1}'));
 insert into hasil values('merek_salah',public.create_order(t,'tsalah','{"workshop":"workshop_andri","paket":"32","merek_layar":"MSI","qty":1}'));
 insert into hasil values('order25',public.create_order(t,'t25','{"workshop":"workshop_andri","paket":"25","merek_layar":"MSI","qty":1}'));
 insert into hasil values('order27_144',public.create_order(t,'t27a','{"workshop":"workshop_andri","paket":"27-144","merek_layar":"MSI","qty":1}'));
 insert into hasil values('order27_200',public.create_order(t,'t27b','{"workshop":"workshop_andri","paket":"27-200","merek_layar":"MSI","qty":1}'));
 insert into hasil values('tanpa_layar',public.create_order(t,'ttanpa','{"workshop":"workshop_andri","paket":"tanpa-layar","merek_layar":"Tanpa Layar","ps":"PS4 Slim Hen 9","qty":1}'));
 insert into hasil values('bawa25',public.create_order(t,'tbawa25','{"workshop":"workshop_andri","paket":"bawa-sendiri-25","merek_layar":"Bawa Layar Sendiri","qty":1}'));
 insert into hasil values('bawa32',public.create_order(t,'tbawa32','{"workshop":"workshop_andri","paket":"bawa-sendiri-32","merek_layar":"Bawa Layar Sendiri","qty":1}'));
 insert into hasil values('pending_kurang',public.create_order(t,'tkurang','{"workshop":"workshop_riski","paket":"32","merek_layar":"TCL","qty":1}'));
 insert into hasil values('kirim',public.create_mutation(t,'kirim','Kabel Power 3m',1,'workshop_riski'));
 insert into hasil values('stok_tv_andri',to_jsonb((select stok from stock_balances where nama='TV TCL' and location_id='workshop_andri')));
 insert into hasil values('shortages',to_jsonb((select count(*) from shortages)));
 insert into hasil values('audit',to_jsonb((select count(*) from audit_log)));
 insert into hasil values('deductions',to_jsonb((select count(*) from order_deductions)));
 insert into hasil values('ledger_order',to_jsonb((select count(*) from stock_ledger where jenis='order')));
 insert into hasil values('baca_stok',public.get_stock(t)->'ok');
 insert into hasil values('baca_order',public.list_orders(t)->'ok');
 insert into hasil values('cek_sesi',public.check_session(t));
 insert into hasil values('logout',public.logout(t));
 insert into hasil values('sesi_setelah_logout',public.check_session(t));
end $$;
select k,v from hasil;
rollback;
