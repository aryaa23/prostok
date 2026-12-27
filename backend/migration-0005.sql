-- Batalkan dan edit order. Order tidak pernah dihapus; stok dikembalikan lewat ledger.
begin;
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check(status in ('pending','selesai','batal'));

-- create_order menghapus lalu membuat ulang order pending; order batal tidak boleh hidup lagi.
create or replace function public.jaga_order_batal() returns trigger language plpgsql set search_path=public as $$
begin
 if old.status='batal' then raise exception 'Order sudah dibatalkan'; end if;
 return old;
end $$;
drop trigger if exists orders_jaga_batal on public.orders;
create trigger orders_jaga_batal before delete on public.orders for each row execute function public.jaga_order_batal();

-- owner: semua order. admin: hanya order yang dibuat hari ini (WIB).
create or replace function public.boleh_ubah(uid bigint,dibuat timestamptz) returns boolean
language sql security definer set search_path=public as $$
 select exists(select 1 from app_users where id=uid and (role='owner'
   or (dibuat at time zone 'Asia/Jakarta')::date=(now() at time zone 'Asia/Jakarta')::date)) $$;
revoke all on function public.boleh_ubah(bigint,timestamptz) from public,anon,authenticated;

create or replace function public.cancel_order(p_token text,p_order_id bigint,p_alasan text,p_kembalikan boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint; o orders;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into o from orders where id=p_order_id;
 if o.id is null then return jsonb_build_object('ok',false,'error','Order tidak ditemukan'); end if;
 if o.status='batal' then return jsonb_build_object('ok',false,'error','Order sudah dibatalkan'); end if;
 if not boleh_ubah(uid,o.created_at) then return jsonb_build_object('ok',false,'error','Order lama hanya bisa diubah owner'); end if;
 if coalesce(trim(p_alasan),'')='' then return jsonb_build_object('ok',false,'error','Alasan wajib diisi'); end if;
 if p_kembalikan then
   insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
     select item_id,location_id,qty,'batal_order','order:'||o.id,uid from order_deductions where order_id=o.id;
 end if;
 delete from shortages where order_id=o.id;
 update orders set status='batal',keterangan=trim(p_alasan) where id=o.id;
 insert into audit_log(user_id,aksi,detail) values(uid,'cancel_order',
   jsonb_build_object('order_id',o.id,'alasan',trim(p_alasan),'stok_kembali',p_kembalikan));
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.edit_order(p_token text,p_order_id bigint,p jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare uid bigint; o orders; r jsonb;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into o from orders where id=p_order_id;
 if o.id is null then return jsonb_build_object('ok',false,'error','Order tidak ditemukan'); end if;
 if o.status='batal' then return jsonb_build_object('ok',false,'error','Order sudah dibatalkan'); end if;
 if not boleh_ubah(uid,o.created_at) then return jsonb_build_object('ok',false,'error','Order lama hanya bisa diubah owner'); end if;
 -- hanya nama customer yang berubah: stok tidak disentuh
 if (o.payload-'customer'-'tanggal')=(p-'customer'-'tanggal') then
   update orders set customer=p->>'customer',payload=jsonb_set(payload,'{customer}',to_jsonb(coalesce(p->>'customer',''))) where id=o.id;
   insert into audit_log(user_id,aksi,detail) values(uid,'edit_customer',jsonb_build_object('order_id',o.id,'lama',o.customer));
   return jsonb_build_object('ok',true,'order_id',o.id,'status',o.status);
 end if;
 -- blok ini dibatalkan seluruhnya kalau order baru gagal
 begin
   insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
     select item_id,location_id,qty,'batal_order','order:'||o.id,uid from order_deductions where order_id=o.id;
   delete from shortages where order_id=o.id;
   r:=create_order(p_token,'edit:'||o.id||':'||gen_random_uuid(),p);
   if not (r->>'ok')::boolean or (o.status='selesai' and r->>'status'<>'selesai') then raise exception 'gagal_edit'; end if;
   update orders set status='batal',keterangan='Diganti order #'||(r->>'order_id') where id=o.id;
   insert into audit_log(user_id,aksi,detail) values(uid,'edit_order',jsonb_build_object('lama',o.id,'baru',r->'order_id'));
 exception when raise_exception then
   if sqlerrm<>'gagal_edit' then raise; end if;
   return jsonb_build_object('ok',false,'error','Edit ditolak, order lama tetap: '||coalesce(r->>'keterangan',r->>'error','gagal'),
     'kekurangan',r->'kekurangan');
 end;
 return r;
end $$;

-- tambah payload (untuk isi ulang form edit) dan bisa_ubah
create or replace function public.list_orders(p_token text,p_limit int default 100) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'orders',(select coalesce(jsonb_agg(x),'[]') from
  (select jsonb_build_object('id_order',id,'tanggal',tanggal,'customer',customer,'workshop',workshop,'paket',paket,'merek_layar',merek_layar,'ps',ps,'qty',qty,'status',status,'keterangan',keterangan,
     'payload',payload,'bisa_ubah',status<>'batal' and boleh_ubah(uid,created_at)) x
   from orders order by id desc limit least(greatest(p_limit,1),500)) s));
end $$;
grant execute on function public.cancel_order(text,bigint,text,boolean),public.edit_order(text,bigint,jsonb) to anon,authenticated;
commit;
