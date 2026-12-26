create extension if not exists pgcrypto;

create table public.app_users(
 id bigint generated always as identity primary key,
 nama text not null unique,
 role text not null check(role in ('admin','owner')),
 pin_hash text,
 aktif boolean not null default false,
 gagal_login int not null default 0,
 terkunci_sampai timestamptz,
 created_at timestamptz not null default now());
create table public.sessions(
 token_hash text primary key,
 user_id bigint not null references public.app_users(id),
 expires_at timestamptz not null);
create table public.locations(
 id text primary key, nama text not null);
create table public.items(
 id bigint generated always as identity primary key,
 nama text not null unique,
 kategori text,
 min_stok int not null default 0 check(min_stok>=0),
 aktif boolean not null default true);
create table public.item_aliases(
 alias text primary key,
 item_id bigint not null references public.items(id));
create table public.stock_ledger(
 id bigint generated always as identity primary key,
 item_id bigint not null references public.items(id),
 location_id text not null references public.locations(id),
 qty int not null check(qty<>0),
 jenis text not null,
 ref text,
 transfer_id uuid,
 user_id bigint references public.app_users(id),
 created_at timestamptz not null default now());
create index stock_ledger_item_loc on public.stock_ledger(item_id,location_id);
create table public.orders(
 id bigint generated always as identity primary key,
 client_id text not null unique,
 customer text, tanggal date not null default current_date,
 workshop text references public.locations(id),
 paket text, merek_layar text, ps text,
 qty int, status text not null check(status in ('pending','selesai')),
 keterangan text, payload jsonb not null,
 user_id bigint references public.app_users(id),
 created_at timestamptz not null default now());
create table public.order_deductions(
 order_id bigint not null references public.orders(id),
 item_id bigint not null references public.items(id),
 location_id text not null references public.locations(id),
 qty int not null check(qty>0),
 primary key(order_id,item_id,location_id));
create table public.shortages(
 id bigint generated always as identity primary key,
 order_id bigint references public.orders(id),
 item_id bigint references public.items(id),
 location_id text references public.locations(id),
 kurang int, keterangan text,
 created_at timestamptz not null default now());
create table public.audit_log(
 id bigint generated always as identity primary key,
 user_id bigint references public.app_users(id),
 aksi text not null, detail jsonb,
 created_at timestamptz not null default now());
create table public.package_components(
 paket text not null, merek_layar text not null,
 item_nama text not null, sumber text not null check(sumber in ('gudang','workshop')),
 qty int not null check(qty>0),
 primary key(paket,merek_layar,item_nama,sumber));

create view public.stock_balances as
 select i.id item_id,i.nama,l.id location_id,coalesce(sum(s.qty),0)::int stok
 from public.items i cross join public.locations l
 left join public.stock_ledger s on s.item_id=i.id and s.location_id=l.id
 group by i.id,i.nama,l.id;

alter table public.app_users enable row level security;
alter table public.sessions enable row level security;
alter table public.locations enable row level security;
alter table public.items enable row level security;
alter table public.item_aliases enable row level security;
alter table public.stock_ledger enable row level security;
alter table public.orders enable row level security;
alter table public.order_deductions enable row level security;
alter table public.shortages enable row level security;
alter table public.audit_log enable row level security;
alter table public.package_components enable row level security;

insert into public.locations values
 ('gudang','Gudang'),('workshop_andri','Workshop Andri'),('workshop_riski','Workshop Riski')
on conflict do nothing;
insert into public.app_users(nama,role) values
 ('Arya','admin'),('Rifki','admin'),('Fikri','owner')
on conflict(nama) do nothing;

insert into public.items(nama) values
('PS3 21'),('PS3 25'),('PS4 Fat Hen 9'),('PS4 Fat Hen 11/12/13'),('PS4 Slim Hen 9'),('PS4 Slim Hen 11/12/13'),('PS4 Pro Hen 9'),('PS4 Pro Hen 11/12/13'),('PS5 SLIM DISC'),('PS5 SLIM DIGITAL'),
('PS3 OM'),('PS3 OP'),('PS4 OM'),('PS4 OP'),
('HDMI 25 INCH'),('HDMI 32 INCH'),('HDMI Biasa'),('Kabel Tipe C'),('Kabel Tipe C - Polos'),('Kabel Tipe C - PT'),('Kabel Tipe C to Micro USB'),('Kabel Tipe C to Tipe C'),('Kabel USB to Tipe C'),('Kabel Power 3m'),('Kabel Power Kecil'),
('Bardi'),('Nintendo Hub'),('Holder Nintendo'),('Android Tv'),('OTG Tipe C to USB'),('OTG USB to Tipe C'),('OTG USB to Tipe C (with Tali)'),('Tas PlayBox'),('Raincover'),
('Hardisk 250GB'),('Hardisk 500GB'),('Hardisk 750GB'),('Hardisk 1TB'),
('TV TCL'),('TV Samsung'),('Monitor 22 Inch'),('Monitor 25 Inch 120Hz MSI'),('Monitor 27 Inch 144Hz MSI'),('Monitor 27 Inch 200Hz MSI'),('Charger Nintendo'),('Timer')
on conflict(nama) do nothing;

insert into public.package_components values
('32','TCL','TV TCL','workshop',1),('32','TCL','HDMI 32 INCH','workshop',1),('32','TCL','Kabel Power 3m','gudang',1),
('32','Samsung','TV Samsung','workshop',1),('32','Samsung','HDMI 32 INCH','workshop',1),('32','Samsung','Kabel Power 3m','gudang',1),
('25','MSI','Monitor 25 Inch 120Hz MSI','workshop',1),('25','MSI','HDMI 25 INCH','workshop',1),
('27-144','MSI','Monitor 27 Inch 144Hz MSI','workshop',1),
('27-200','MSI','Monitor 27 Inch 200Hz MSI','workshop',1),
('bawa-sendiri-25','Bawa Layar Sendiri','HDMI 25 INCH','workshop',1),('bawa-sendiri-25','Bawa Layar Sendiri','Kabel Power 3m','gudang',1),
('bawa-sendiri-32','Bawa Layar Sendiri','HDMI 32 INCH','workshop',1),('bawa-sendiri-32','Bawa Layar Sendiri','Kabel Power 3m','gudang',1),
('bawa-sendiri-27','Bawa Layar Sendiri','HDMI 32 INCH','workshop',1),('bawa-sendiri-27','Bawa Layar Sendiri','Kabel Power 3m','gudang',1)
on conflict do nothing;

create or replace function public.auth_user(p_token text) returns bigint
language sql security definer set search_path=public as $$
 select user_id from sessions where token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and expires_at>now() $$;

create or replace function public.login(p_nama text,p_pin text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u app_users; t text;
begin
 select * into u from app_users where nama=p_nama;
 if u.id is null or not u.aktif or u.pin_hash is null then return jsonb_build_object('ok',false,'error','PIN belum diatur atau user tidak aktif'); end if;
 if u.terkunci_sampai>now() then return jsonb_build_object('ok',false,'error','Terlalu banyak PIN salah, coba lagi nanti'); end if;
 if u.pin_hash<>extensions.crypt(p_pin,u.pin_hash) then
   update app_users set gagal_login=gagal_login+1,
     terkunci_sampai=case when gagal_login+1>=5 then now()+interval '5 minutes' end where id=u.id;
   return jsonb_build_object('ok',false,'error','PIN salah'); end if;
 update app_users set gagal_login=0,terkunci_sampai=null where id=u.id;
 t=encode(extensions.gen_random_bytes(32),'hex');
 insert into sessions values(encode(extensions.digest(t,'sha256'),'hex'),u.id,now()+interval '12 hours');
 return jsonb_build_object('ok',true,'token',t,'nama',u.nama,'role',u.role);
end $$;

create or replace function public.create_order(p_token text,p_client_id text,p jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; o orders; ws text; qord int; ded record; kurang jsonb:='[]'; alasan text;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into o from orders where client_id=p_client_id;
 if o.id is not null then if o.payload is distinct from p then return jsonb_build_object('ok',false,'error','client_id sama payload beda: konflik, order lama tidak diubah','order_id',o.id); end if; if o.status='selesai' then return jsonb_build_object('ok',true,'order_id',o.id,'id_order',o.id,'tanggal',o.tanggal,'status',o.status,'keterangan',o.keterangan,'duplikat',true); end if; delete from shortages where order_id=o.id; delete from orders where id=o.id; end if;
 ws:=p->>'workshop'; qord:=nullif(p->>'qty','')::int;
 if ws not in ('workshop_andri','workshop_riski') or coalesce(p->>'paket','')='' or coalesce(p->>'merek_layar','')='' or qord is null or qord<=0 then
   alasan:='Workshop, paket, merek layar, dan qty > 0 wajib diisi';
 elsif not exists(select 1 from package_components where paket=p->>'paket' and merek_layar=p->>'merek_layar')
       and p->>'paket'<>'tanpa-layar' then
   alasan:='Merek layar tidak sesuai paket';
 end if;
 insert into orders(client_id,customer,tanggal,workshop,paket,merek_layar,ps,qty,status,keterangan,payload,user_id)
 values(p_client_id,p->>'customer',coalesce(nullif(p->>'tanggal','')::date,current_date),case when ws in('workshop_andri','workshop_riski') then ws end,
   p->>'paket',p->>'merek_layar',p->>'ps',qord,'pending',alasan,p,uid) returning * into o;
 if alasan is not null then
   return jsonb_build_object('ok',true,'order_id',o.id,'status','pending','keterangan',alasan); end if;
 -- kumpulkan potongan: paket + PS (gudang) + add-on maks 3
 drop table if exists _ded; create temp table _ded(item_id bigint,location_id text,qty int) on commit drop;
 insert into _ded select i.id,case pc.sumber when 'gudang' then 'gudang' else ws end,pc.qty*qord
   from package_components pc join items i on i.nama=pc.item_nama
   where pc.paket=p->>'paket' and pc.merek_layar=p->>'merek_layar';
 if coalesce(p->>'ps','')<>'' then
   insert into _ded select id,'gudang',qord from items where nama=p->>'ps';
   if not found then alasan:='PS tidak ditemukan: '||(p->>'ps'); end if;
 end if;
 insert into _ded select i.id,case when a->>'nama'='Timer' then ws else 'gudang' end,(a->>'qty')::int
   from jsonb_array_elements(coalesce(p->'addons','[]')) a join items i on i.nama=a->>'nama'
   where (a->>'qty')::int>0;
 if jsonb_array_length(coalesce(p->'addons','[]'))>3 then alasan:='Add-on maksimal 3'; end if;
 if alasan is not null then
   update orders set keterangan=alasan where id=o.id;
   return jsonb_build_object('ok',true,'order_id',o.id,'status','pending','keterangan',alasan); end if;
 -- gabung per item+lokasi, cek stok semua dulu
 drop table if exists _agg; create temp table _agg on commit drop as
   select item_id,location_id,sum(qty)::int qty from _ded group by 1,2;
 select coalesce(jsonb_agg(jsonb_build_object('item',i.nama,'lokasi',a.location_id,'butuh',a.qty,'stok',b.stok)),'[]')
   into kurang from _agg a join items i on i.id=a.item_id
   join stock_balances b on b.item_id=a.item_id and b.location_id=a.location_id
   where b.stok<a.qty;
 if jsonb_array_length(kurang)>0 then
   insert into shortages(order_id,item_id,location_id,kurang,keterangan)
     select o.id,a.item_id,a.location_id,a.qty-b.stok,'Stok kurang' from _agg a
     join stock_balances b on b.item_id=a.item_id and b.location_id=a.location_id where b.stok<a.qty;
   update orders set keterangan='Stok kurang' where id=o.id;
   return jsonb_build_object('ok',true,'order_id',o.id,'status','pending','keterangan','Stok kurang','kekurangan',kurang);
 end if;
 insert into order_deductions select o.id,item_id,location_id,qty from _agg;
 insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
   select item_id,location_id,-qty,'order','order:'||o.id,uid from _agg;
 update orders set status='selesai',keterangan=null where id=o.id;
 insert into audit_log(user_id,aksi,detail) values(uid,'create_order',jsonb_build_object('order_id',o.id));
 return jsonb_build_object('ok',true,'order_id',o.id,'status','selesai');
end $$;

create or replace function public.create_mutation(p_token text,p_jenis text,p_item text,p_qty int,p_workshop text default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; it items; tid uuid:=gen_random_uuid(); bal int;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 if p_qty is null or p_qty<=0 then return jsonb_build_object('ok',false,'error','Qty harus > 0'); end if;
 select * into it from items where nama=p_item;
 if it.id is null then return jsonb_build_object('ok',false,'error','Item tidak ditemukan'); end if;
 if p_jenis='masuk' then
   insert into stock_ledger(item_id,location_id,qty,jenis,user_id) values(it.id,'gudang',p_qty,'masuk',uid);
 elsif p_jenis='keluar' then
   select stok into bal from stock_balances where item_id=it.id and location_id='gudang';
   if bal<p_qty then return jsonb_build_object('ok',false,'error','Stok gudang kurang'); end if;
   insert into stock_ledger(item_id,location_id,qty,jenis,user_id) values(it.id,'gudang',-p_qty,'keluar',uid);
 elsif p_jenis='kirim' then
   if p_workshop not in('workshop_andri','workshop_riski') then return jsonb_build_object('ok',false,'error','Workshop tujuan tidak valid'); end if;
   select stok into bal from stock_balances where item_id=it.id and location_id='gudang';
   if bal<p_qty then return jsonb_build_object('ok',false,'error','Stok gudang kurang'); end if;
   insert into stock_ledger(item_id,location_id,qty,jenis,transfer_id,user_id) values
     (it.id,'gudang',-p_qty,'kirim',tid,uid),
     ((select id from items where nama=case when it.nama='Kabel Tipe C - PT' then 'Kabel Tipe C' else it.nama end),p_workshop,p_qty,'kirim',tid,uid);
 elsif p_jenis='masuk_workshop' then
   insert into stock_ledger(item_id,location_id,qty,jenis,user_id) values
     ((select id from items where nama=case when it.nama='Kabel Tipe C - PT' then 'Kabel Tipe C' else it.nama end),p_workshop,p_qty,'masuk_workshop',uid);
 elsif p_jenis='keluar_workshop' then
   select stok into bal from stock_balances where nama=case when it.nama='Kabel Tipe C - PT' then 'Kabel Tipe C' else it.nama end and location_id=p_workshop;
   if bal<p_qty then return jsonb_build_object('ok',false,'error','Stok workshop kurang'); end if;
   insert into stock_ledger(item_id,location_id,qty,jenis,user_id) values
     ((select id from items where nama=case when it.nama='Kabel Tipe C - PT' then 'Kabel Tipe C' else it.nama end),p_workshop,-p_qty,'keluar_workshop',uid);
 else return jsonb_build_object('ok',false,'error','Jenis mutasi tidak dikenal'); end if;
 insert into audit_log(user_id,aksi,detail) values(uid,'mutasi',jsonb_build_object('jenis',p_jenis,'item',p_item,'qty',p_qty,'workshop',p_workshop));
 return jsonb_build_object('ok',true);
end $$;

revoke all on all tables in schema public from anon,authenticated;
revoke all on public.stock_balances from anon,authenticated;
grant execute on function public.login(text,text),public.create_order(text,text,jsonb),
 public.create_mutation(text,text,text,int,text) to anon,authenticated;
