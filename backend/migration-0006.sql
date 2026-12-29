-- Master produk/paket prostok. Harga awal 0, admin ubah lewat RPC.
create table if not exists public.master_tipe(id bigint generated always as identity primary key,nama text unique not null,aktif boolean not null default true,diubah_oleh bigint references public.app_users(id),diubah_pada timestamptz not null default now());
create table if not exists public.master_ukuran(id bigint generated always as identity primary key,nama text unique not null,aktif boolean not null default true,diubah_oleh bigint references public.app_users(id),diubah_pada timestamptz not null default now());
create table if not exists public.master_harga(tipe text not null,ukuran text not null,harga bigint not null default 0 check(harga>=0),diubah_oleh bigint references public.app_users(id),diubah_pada timestamptz not null default now(),primary key(tipe,ukuran));
create table if not exists public.master_komponen(id bigint generated always as identity primary key,ukuran text not null,item_nama text not null,sumber text not null check(sumber in('gudang','workshop')),qty int not null check(qty>0),aktif boolean not null default true,diubah_oleh bigint references public.app_users(id),diubah_pada timestamptz not null default now(),unique(ukuran,item_nama,sumber));
alter table public.orders add column if not exists tipe text,add column if not exists ukuran text,add column if not exists generasi text,add column if not exists harga bigint;
alter table public.master_tipe enable row level security; alter table public.master_ukuran enable row level security;
alter table public.master_harga enable row level security; alter table public.master_komponen enable row level security;
revoke all on public.master_tipe,public.master_ukuran,public.master_harga,public.master_komponen from anon,authenticated;
insert into public.master_tipe(nama) values('Elite'),('Techno'),('Master') on conflict(nama) do nothing;
insert into public.master_ukuran(nama) values('25'),('27'),('32') on conflict(nama) do nothing;
insert into public.master_harga(tipe,ukuran) select t.nama,u.nama from public.master_tipe t cross join public.master_ukuran u on conflict do nothing;
insert into public.master_komponen(ukuran,item_nama,sumber,qty) values
('25','Monitor 25 Inch 120Hz MSI','workshop',1),('25','HDMI 25 INCH','workshop',1),
('27','Monitor 27 Inch 144Hz MSI','workshop',1),
('32','HDMI 32 INCH','workshop',1),('32','Kabel Power 3m','gudang',1)
on conflict(ukuran,item_nama,sumber) do nothing;

create or replace function public.is_admin(p_token text) returns bigint language sql security definer set search_path=public as $$
 select u.id from sessions s join app_users u on u.id=s.user_id where s.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and s.expires_at>now() and u.aktif and u.role='admin' $$;

create or replace function public.get_master_data(p_token text) returns jsonb language plpgsql security definer set search_path=public as $$
begin if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,
 'tipe',(select coalesce(jsonb_agg(jsonb_build_object('nama',nama,'aktif',aktif) order by nama),'[]') from master_tipe),
 'ukuran',(select coalesce(jsonb_agg(jsonb_build_object('nama',nama,'aktif',aktif) order by nama),'[]') from master_ukuran),
 'harga',(select coalesce(jsonb_agg(jsonb_build_object('tipe',tipe,'ukuran',ukuran,'harga',harga) order by tipe,ukuran),'[]') from master_harga),
 'komponen',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'ukuran',ukuran,'item',item_nama,'sumber',sumber,'qty',qty,'aktif',aktif) order by ukuran,id),'[]') from master_komponen));
end $$;

create or replace function public.master_simpan(p_token text,p_jenis text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint:=is_admin(p_token);
begin if uid is null then return jsonb_build_object('ok',false,'error','Hanya admin'); end if;
 if p_jenis='tipe' then insert into master_tipe(nama,aktif,diubah_oleh,diubah_pada) values(p->>'nama',coalesce((p->>'aktif')::boolean,true),uid,now())
   on conflict(nama) do update set aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now();
   insert into master_harga(tipe,ukuran) select p->>'nama',nama from master_ukuran on conflict do nothing;
 elsif p_jenis='ukuran' then insert into master_ukuran(nama,aktif,diubah_oleh,diubah_pada) values(p->>'nama',coalesce((p->>'aktif')::boolean,true),uid,now())
   on conflict(nama) do update set aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now();
   insert into master_harga(tipe,ukuran) select nama,p->>'nama' from master_tipe on conflict do nothing;
 elsif p_jenis='harga' then insert into master_harga(tipe,ukuran,harga,diubah_oleh,diubah_pada) values(p->>'tipe',p->>'ukuran',(p->>'harga')::bigint,uid,now())
   on conflict(tipe,ukuran) do update set harga=excluded.harga,diubah_oleh=uid,diubah_pada=now();
 elsif p_jenis='komponen' then
   if p ? 'id' and (p->>'id') is not null then update master_komponen set ukuran=p->>'ukuran',item_nama=p->>'item',sumber=p->>'sumber',qty=(p->>'qty')::int,aktif=coalesce((p->>'aktif')::boolean,true),diubah_oleh=uid,diubah_pada=now() where id=(p->>'id')::bigint;
   else insert into master_komponen(ukuran,item_nama,sumber,qty,aktif,diubah_oleh) values(p->>'ukuran',p->>'item',p->>'sumber',(p->>'qty')::int,coalesce((p->>'aktif')::boolean,true),uid)
     on conflict(ukuran,item_nama,sumber) do update set qty=excluded.qty,aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now(); end if;
 else return jsonb_build_object('ok',false,'error','Jenis master tidak dikenal'); end if;
 insert into audit_log(user_id,aksi,detail) values(uid,'master_'||p_jenis,p);
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.preview_order_master(p_token text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare h bigint; q int:=coalesce((p->>'qty')::int,1);
begin if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select harga into h from master_harga where tipe=p->>'tipe' and ukuran=p->>'ukuran';
 return jsonb_build_object('ok',true,'harga_satuan',coalesce(h,0),'harga_total',coalesce(h,0)*q,
 'komponen',(select coalesce(jsonb_agg(jsonb_build_object('item',item_nama,'sumber',sumber,'qty',qty*q)),'[]') from master_komponen where ukuran=p->>'ukuran' and aktif));
end $$;

-- Order dari master: komponen ukuran + layar (item TV/monitor pilihan) + PS gudang + addons maks 3.
create or replace function public.create_order_master(p_token text,p_client_id text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint:=auth_user(p_token); oid bigint; qord int:=coalesce((p->>'qty')::int,0); h bigint; ex orders%rowtype; r record; kurang jsonb:='[]';
begin if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into ex from orders where client_id=p_client_id;
 if found then
   if ex.payload<>p then return jsonb_build_object('ok',false,'error','client_id sama payload beda: konflik, order lama tidak diubah','order_id',ex.id); end if;
   if ex.status='selesai' then return jsonb_build_object('ok',true,'duplikat',true,'order_id',ex.id,'id_order',ex.id,'status','selesai','harga',ex.harga); end if;
   delete from shortages where order_id=ex.id; delete from orders where id=ex.id;
 end if;
 select harga into h from master_harga where tipe=p->>'tipe' and ukuran=p->>'ukuran';
 insert into orders(client_id,customer,tanggal,workshop,paket,merek_layar,ps,qty,status,keterangan,payload,user_id,tipe,ukuran,generasi,harga)
 values(p_client_id,p->>'customer',coalesce((p->>'tanggal')::date,current_date),p->>'workshop',p->>'ukuran',p->>'layar',nullif(p->>'ps',''),greatest(qord,0),'pending','',p,uid,p->>'tipe',p->>'ukuran',p->>'generasi',coalesce(h,0)*greatest(qord,0)) returning id into oid;
 if qord<=0 or p->>'workshop' not in('workshop_andri','workshop_riski')
    or not exists(select 1 from master_tipe where nama=p->>'tipe' and aktif)
    or not exists(select 1 from master_ukuran where nama=p->>'ukuran' and aktif) then
   update orders set keterangan='Data order tidak lengkap/tidak valid' where id=oid;
   return jsonb_build_object('ok',true,'order_id',oid,'status','pending','keterangan','Data order tidak lengkap/tidak valid'); end if;
 drop table if exists _ded; create temp table _ded(item text,lokasi text,qty int) on commit drop;
 insert into _ded select item_nama,case when sumber='gudang' then 'gudang' else p->>'workshop' end,qty*qord from master_komponen where ukuran=p->>'ukuran' and aktif;
 if coalesce(p->>'layar','') not in('','Tanpa Layar','Bawa Layar Sendiri') then
   insert into _ded values(case when p->>'layar' in('TCL','Samsung') then 'TV '||(p->>'layar') else p->>'layar' end,p->>'workshop',qord); end if;
 if coalesce(p->>'ps','')<>'' then insert into _ded values(p->>'ps','gudang',qord); end if;
 insert into _ded select a->>'nama',case when a->>'nama'='Timer' then p->>'workshop' else 'gudang' end,(a->>'qty')::int
   from jsonb_array_elements(coalesce(p->'addons','[]')) a;
 if jsonb_array_length(coalesce(p->'addons','[]'))>3 then
   update orders set keterangan='Add-on maksimal 3' where id=oid;
   return jsonb_build_object('ok',true,'order_id',oid,'status','pending','keterangan','Add-on maksimal 3'); end if;
 drop table if exists _agg; create temp table _agg on commit drop as select item,lokasi,sum(qty) qty from _ded group by item,lokasi;
 for r in select a.item,a.lokasi,a.qty,coalesce(b.stok,0) stok from _agg a
   left join items i on i.nama=a.item left join stock_balances b on b.item_id=i.id and b.location_id=a.lokasi loop
   if r.stok<r.qty then kurang:=kurang||jsonb_build_object('item',r.item,'lokasi',r.lokasi,'kurang',r.qty-r.stok);
     insert into shortages(order_id,item_id,location_id,kurang,keterangan) select oid,id,r.lokasi,r.qty-r.stok,'Stok kurang' from items where nama=r.item; end if;
 end loop;
 if jsonb_array_length(kurang)>0 then update orders set keterangan='Stok kurang' where id=oid;
   return jsonb_build_object('ok',true,'order_id',oid,'status','pending','keterangan','Stok kurang','kekurangan',kurang,'harga',coalesce(h,0)*qord); end if;
 insert into order_deductions(order_id,item_id,location_id,qty) select oid,i.id,a.lokasi,a.qty from _agg a join items i on i.nama=a.item;
 insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
   select i.id,a.lokasi,-a.qty,'order','order:'||oid,uid from _agg a join items i on i.nama=a.item;
 update orders set status='selesai' where id=oid;
 insert into audit_log(user_id,aksi,detail) values(uid,'create_order_master',jsonb_build_object('order_id',oid,'payload',p));
 return jsonb_build_object('ok',true,'order_id',oid,'id_order',oid,'status','selesai','harga',coalesce(h,0)*qord);
end $$;
grant execute on function public.get_master_data(text),public.master_simpan(text,text,jsonb),public.preview_order_master(text,jsonb),public.create_order_master(text,text,jsonb) to anon,authenticated;

-- Fix QC Pixel: layar per ukuran, validasi qty/item, preview final, master ketat, harga 0 pending.
create or replace function public.deduksi_master(p jsonb) returns table(item text,lokasi text,qty int) language plpgsql security definer set search_path=public as $$
declare q int:=coalesce((p->>'qty')::int,0); layar text:=coalesce(p->>'layar','');
begin
 return query select k.item_nama,case when k.sumber='gudang' then 'gudang' else p->>'workshop' end,k.qty*q
  from master_komponen k where k.ukuran=p->>'ukuran' and k.aktif
  and not (layar='Tanpa Layar' and (k.item_nama like 'Monitor%' or k.item_nama like 'TV %' or k.item_nama like 'HDMI%' or k.item_nama='Kabel Power 3m'))
  and not (layar='Bawa Layar Sendiri' and (k.item_nama like 'Monitor%' or k.item_nama like 'TV %'));
 if layar='Bawa Layar Sendiri' then
   if not exists(select 1 from master_komponen where ukuran=p->>'ukuran' and aktif and item_nama='Kabel Power 3m') then return query select 'Kabel Power 3m','gudang',q; end if;
   if p->>'ukuran'='27' then return query select 'HDMI 32 INCH',p->>'workshop',q; end if;
 end if;
 if p->>'ukuran'='32' and layar in('TCL','Samsung') then return query select 'TV '||layar,p->>'workshop',q; end if;
 if coalesce(p->>'ps','')<>'' then return query select p->>'ps','gudang',q; end if;
 return query select a->>'nama',case when a->>'nama'='Timer' then p->>'workshop' else 'gudang' end,(a->>'qty')::int
  from jsonb_array_elements(coalesce(p->'addons','[]')) a;
end $$;

create or replace function public.validasi_order_master(p jsonb) returns text language plpgsql security definer set search_path=public as $$
declare layar text:=coalesce(p->>'layar',''); a jsonb;
begin
 if coalesce((p->>'qty')::int,0)<=0 then return 'Qty harus lebih dari 0'; end if;
 if p->>'workshop' not in('workshop_andri','workshop_riski') then return 'Workshop tidak valid'; end if;
 if not exists(select 1 from master_tipe where nama=p->>'tipe' and aktif) then return 'Tipe tidak dikenal/nonaktif'; end if;
 if not exists(select 1 from master_ukuran where nama=p->>'ukuran' and aktif) then return 'Ukuran tidak dikenal/nonaktif'; end if;
 if p->>'ukuran'='32' and layar not in('TCL','Samsung','Tanpa Layar','Bawa Layar Sendiri') then return 'Layar 32 harus TCL/Samsung/Tanpa Layar/Bawa Layar Sendiri'; end if;
 if p->>'ukuran' in('25','27') and layar not in('MSI','Tanpa Layar','Bawa Layar Sendiri') then return 'Layar 25/27 harus MSI/Tanpa Layar/Bawa Layar Sendiri'; end if;
 if coalesce(p->>'ps','')<>'' and not exists(select 1 from items where nama=p->>'ps' and kategori='PS') then return 'PS tidak dikenal'; end if;
 if jsonb_array_length(coalesce(p->'addons','[]'))>3 then return 'Add-on maksimal 3'; end if;
 for a in select * from jsonb_array_elements(coalesce(p->'addons','[]')) loop
   if coalesce((a->>'qty')::int,0)<=0 then return 'Qty add-on harus lebih dari 0'; end if;
   if not exists(select 1 from items where nama=a->>'nama') then return 'Add-on tidak dikenal: '||(a->>'nama'); end if;
 end loop;
 return null;
end $$;

create or replace function public.preview_order_master(p_token text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare h bigint; q int:=coalesce((p->>'qty')::int,0); err text;
begin if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 err:=validasi_order_master(p); if err is not null then return jsonb_build_object('ok',false,'error',err); end if;
 select harga into h from master_harga where tipe=p->>'tipe' and ukuran=p->>'ukuran';
 return jsonb_build_object('ok',true,'harga_satuan',coalesce(h,0),'harga_total',coalesce(h,0)*q,'peringatan',case when coalesce(h,0)=0 then 'Harga belum diisi admin' end,
 'komponen',(select coalesce(jsonb_agg(jsonb_build_object('item',item,'lokasi',lokasi,'qty',qty)),'[]') from (select item,lokasi,sum(qty) qty from deduksi_master(p) group by item,lokasi) d));
end $$;

create or replace function public.create_order_master(p_token text,p_client_id text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint:=auth_user(p_token); oid bigint; qord int:=coalesce((p->>'qty')::int,0); h bigint; ex orders%rowtype; r record; kurang jsonb:='[]'; err text;
begin if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into ex from orders where client_id=p_client_id;
 if found then
   if ex.payload<>p then return jsonb_build_object('ok',false,'error','client_id sama payload beda: konflik, order lama tidak diubah','order_id',ex.id); end if;
   if ex.status='selesai' then return jsonb_build_object('ok',true,'duplikat',true,'order_id',ex.id,'id_order',ex.id,'status','selesai','harga',ex.harga); end if;
   delete from shortages where order_id=ex.id; delete from orders where id=ex.id;
 end if;
 select harga into h from master_harga where tipe=p->>'tipe' and ukuran=p->>'ukuran';
 insert into orders(client_id,customer,tanggal,workshop,paket,merek_layar,ps,qty,status,keterangan,payload,user_id,tipe,ukuran,generasi,harga)
 values(p_client_id,p->>'customer',coalesce((p->>'tanggal')::date,current_date),p->>'workshop',p->>'ukuran',p->>'layar',nullif(p->>'ps',''),greatest(qord,0),'pending','',p,uid,p->>'tipe',p->>'ukuran',p->>'generasi',coalesce(h,0)*greatest(qord,0)) returning id into oid;
 err:=validasi_order_master(p);
 if err is null and coalesce(h,0)=0 then err:='Harga belum diisi admin'; end if;
 if err is not null then update orders set keterangan=err where id=oid;
   return jsonb_build_object('ok',true,'order_id',oid,'status','pending','keterangan',err); end if;
 drop table if exists _agg; create temp table _agg on commit drop as select item,lokasi,sum(qty) qty from deduksi_master(p) group by item,lokasi;
 for r in select a.item,a.lokasi,a.qty,coalesce(b.stok,0) stok from _agg a
   left join items i on i.nama=a.item left join stock_balances b on b.item_id=i.id and b.location_id=a.lokasi loop
   if r.stok<r.qty then kurang:=kurang||jsonb_build_object('item',r.item,'lokasi',r.lokasi,'kurang',r.qty-r.stok);
     insert into shortages(order_id,item_id,location_id,kurang,keterangan) select oid,id,r.lokasi,r.qty-r.stok,'Stok kurang' from items where nama=r.item; end if;
 end loop;
 if jsonb_array_length(kurang)>0 then update orders set keterangan='Stok kurang' where id=oid;
   return jsonb_build_object('ok',true,'order_id',oid,'status','pending','keterangan','Stok kurang','kekurangan',kurang,'harga',coalesce(h,0)*qord); end if;
 insert into order_deductions(order_id,item_id,location_id,qty) select oid,i.id,a.lokasi,a.qty from _agg a join items i on i.nama=a.item;
 insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
   select i.id,a.lokasi,-a.qty,'order','order:'||oid,uid from _agg a join items i on i.nama=a.item;
 update orders set status='selesai' where id=oid;
 insert into audit_log(user_id,aksi,detail) values(uid,'create_order_master',jsonb_build_object('order_id',oid,'payload',p));
 return jsonb_build_object('ok',true,'order_id',oid,'id_order',oid,'status','selesai','harga',coalesce(h,0)*qord);
end $$;

create or replace function public.master_simpan(p_token text,p_jenis text,p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint:=is_admin(p_token); n int;
begin if uid is null then return jsonb_build_object('ok',false,'error','Hanya admin'); end if;
 if p_jenis='tipe' then
   if coalesce(p->>'nama','')='' then return jsonb_build_object('ok',false,'error','Nama tipe wajib'); end if;
   insert into master_tipe(nama,aktif,diubah_oleh,diubah_pada) values(p->>'nama',coalesce((p->>'aktif')::boolean,true),uid,now())
   on conflict(nama) do update set aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now();
   insert into master_harga(tipe,ukuran) select p->>'nama',nama from master_ukuran on conflict do nothing;
 elsif p_jenis='ukuran' then
   if coalesce(p->>'nama','')='' then return jsonb_build_object('ok',false,'error','Nama ukuran wajib'); end if;
   insert into master_ukuran(nama,aktif,diubah_oleh,diubah_pada) values(p->>'nama',coalesce((p->>'aktif')::boolean,true),uid,now())
   on conflict(nama) do update set aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now();
   insert into master_harga(tipe,ukuran) select nama,p->>'nama' from master_tipe on conflict do nothing;
 elsif p_jenis='harga' then
   if not exists(select 1 from master_tipe where nama=p->>'tipe') then return jsonb_build_object('ok',false,'error','Tipe tidak dikenal'); end if;
   if not exists(select 1 from master_ukuran where nama=p->>'ukuran') then return jsonb_build_object('ok',false,'error','Ukuran tidak dikenal'); end if;
   if coalesce((p->>'harga')::bigint,-1)<0 then return jsonb_build_object('ok',false,'error','Harga tidak valid'); end if;
   insert into master_harga(tipe,ukuran,harga,diubah_oleh,diubah_pada) values(p->>'tipe',p->>'ukuran',(p->>'harga')::bigint,uid,now())
   on conflict(tipe,ukuran) do update set harga=excluded.harga,diubah_oleh=uid,diubah_pada=now();
 elsif p_jenis='komponen' then
   if not exists(select 1 from master_ukuran where nama=p->>'ukuran') then return jsonb_build_object('ok',false,'error','Ukuran tidak dikenal'); end if;
   if not exists(select 1 from items where nama=p->>'item') then return jsonb_build_object('ok',false,'error','Item tidak dikenal'); end if;
   if p->>'sumber' not in('gudang','workshop') or coalesce((p->>'qty')::int,0)<=0 then return jsonb_build_object('ok',false,'error','Sumber/qty komponen tidak valid'); end if;
   if p ? 'id' and (p->>'id') is not null then
     update master_komponen set ukuran=p->>'ukuran',item_nama=p->>'item',sumber=p->>'sumber',qty=(p->>'qty')::int,aktif=coalesce((p->>'aktif')::boolean,true),diubah_oleh=uid,diubah_pada=now() where id=(p->>'id')::bigint;
     get diagnostics n=row_count; if n=0 then return jsonb_build_object('ok',false,'error','Komponen tidak ditemukan'); end if;
   else insert into master_komponen(ukuran,item_nama,sumber,qty,aktif,diubah_oleh) values(p->>'ukuran',p->>'item',p->>'sumber',(p->>'qty')::int,coalesce((p->>'aktif')::boolean,true),uid)
     on conflict(ukuran,item_nama,sumber) do update set qty=excluded.qty,aktif=excluded.aktif,diubah_oleh=uid,diubah_pada=now(); end if;
 else return jsonb_build_object('ok',false,'error','Jenis master tidak dikenal'); end if;
 insert into audit_log(user_id,aksi,detail) values(uid,'master_'||p_jenis,p);
 return jsonb_build_object('ok',true);
end $$;
grant execute on function public.preview_order_master(text,jsonb),public.create_order_master(text,text,jsonb),public.master_simpan(text,text,jsonb) to anon,authenticated;
