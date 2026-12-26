create or replace function public.check_session(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u app_users;
begin
 select a.* into u from sessions s join app_users a on a.id=s.user_id
  where s.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and s.expires_at>now();
 if u.id is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'nama',u.nama,'role',u.role);
end $$;
create or replace function public.logout(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 delete from sessions where token_hash=encode(extensions.digest(p_token,'sha256'),'hex');
 return jsonb_build_object('ok',true);
end $$;
create or replace function public.get_stock(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'stok',(select coalesce(jsonb_agg(jsonb_build_object(
   'item',nama,'lokasi',location_id,'stok',stok) order by location_id,nama),'[]') from stock_balances));
end $$;
create or replace function public.list_orders(p_token text,p_limit int default 100) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'orders',(select coalesce(jsonb_agg(x),'[]') from
  (select jsonb_build_object('id_order',id,'tanggal',tanggal,'customer',customer,'workshop',workshop,'paket',paket,'merek_layar',merek_layar,'ps',ps,'qty',qty,'status',status,'keterangan',keterangan) x
   from orders order by id desc limit least(greatest(p_limit,1),500)) s));
end $$;
create or replace function public.list_mutations(p_token text,p_limit int default 100) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'mutasi',(select coalesce(jsonb_agg(x),'[]') from
  (select jsonb_build_object('id',s.id,'item',i.nama,'lokasi',s.location_id,'qty',s.qty,'jenis',s.jenis,'ref',s.ref,'transfer_id',s.transfer_id,'waktu',s.created_at) x
   from stock_ledger s join items i on i.id=s.item_id order by s.id desc limit least(greatest(p_limit,1),500)) s));
end $$;
create or replace function public.list_shortages(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'kekurangan',(select coalesce(jsonb_agg(jsonb_build_object(
   'order_id',sh.order_id,'item',i.nama,'lokasi',sh.location_id,'kurang',sh.kurang,
   'keterangan',sh.keterangan) order by sh.id desc),'[]')
   from shortages sh left join items i on i.id=sh.item_id));
end $$;
create or replace function public.get_master(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,
  'items',(select coalesce(jsonb_agg(x order by x->>'kategori',x->>'nama'),'[]') from
   (select jsonb_build_object('nama',i.nama,'kategori',i.kategori,'min_stok',i.min_stok,
     'status',case when coalesce(sum(b.stok),0)<=0 then 'HABIS' when coalesce(sum(b.stok),0)<=i.min_stok then 'MENIPIS' else 'AMAN' end) x
    from items i left join stock_balances b on b.item_id=i.id where i.aktif group by i.id) s),
  'lokasi',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'nama',nama)),'[]') from locations));
end $$;
grant execute on function public.check_session(text),public.logout(text),public.get_stock(text),
 public.list_orders(text,int),public.list_mutations(text,int),public.list_shortages(text),public.get_master(text)
 to anon,authenticated;
