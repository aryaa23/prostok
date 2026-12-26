-- Modul opname prostok: blind count, autosave, penyetuju admin != penghitung
create table if not exists opname_sessions(
 id bigint generated always as identity primary key,
 location_id text not null references locations(id),
 status text not null default 'draft' check(status in('draft','review','approved','rejected')),
 created_by bigint not null references app_users(id),
 approved_by bigint references app_users(id),
 created_at timestamptz not null default now(),
 decided_at timestamptz);
create table if not exists opname_items(
 session_id bigint not null references opname_sessions(id) on delete cascade,
 item_id bigint not null references items(id),
 system_qty int not null,
 counted_qty int check(counted_qty>=0),
 primary key(session_id,item_id));
alter table opname_sessions enable row level security;
alter table opname_items enable row level security;
revoke all on opname_sessions,opname_items from anon,authenticated;

create or replace function public.opname_start(p_token text,p_location text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; sid bigint;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 if p_location not in('gudang','workshop_andri','workshop_riski') then
   return jsonb_build_object('ok',false,'error','Lokasi tidak dikenal'); end if;
 perform pg_advisory_xact_lock(7281);
 insert into opname_sessions(location_id,created_by) values(p_location,uid) returning id into sid;
 insert into opname_items(session_id,item_id,system_qty)
  select sid,item_id,stok from stock_balances where location_id=p_location;
 insert into audit_log(user_id,aksi,detail) values(uid,'opname_start',jsonb_build_object('session',sid,'lokasi',p_location));
 return jsonb_build_object('ok',true,'session_id',sid,'lokasi',p_location,'status','draft');
end $$;

create or replace function public.opname_list(p_token text,p_session bigint) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s opname_sessions;
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select * into s from opname_sessions where id=p_session;
 if s.id is null then return jsonb_build_object('ok',false,'error','Sesi opname tidak ada'); end if;
 -- blind count: system_qty hanya tampil saat review/approved/rejected
 return jsonb_build_object('ok',true,'session_id',s.id,'lokasi',s.location_id,'status',s.status,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('item',i.nama,'kategori',i.kategori,
    'counted_qty',oi.counted_qty,
    'system_qty',case when s.status='draft' then null else oi.system_qty end,
    'selisih',case when s.status='draft' or oi.counted_qty is null then null else oi.counted_qty-oi.system_qty end)
    order by i.kategori,i.nama),'[]')
   from opname_items oi join items i on i.id=oi.item_id where oi.session_id=s.id));
end $$;

create or replace function public.opname_save(p_token text,p_session bigint,p_item text,p_counted int) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; s opname_sessions; n int;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select * into s from opname_sessions where id=p_session;
 if s.id is null or s.status<>'draft' then return jsonb_build_object('ok',false,'error','Opname tidak dalam status draft'); end if;
 if p_counted is null or p_counted<0 then return jsonb_build_object('ok',false,'error','Qty hitung tidak boleh negatif'); end if;
 update opname_items oi set counted_qty=p_counted from items i
  where oi.session_id=p_session and oi.item_id=i.id and i.nama=p_item;
 get diagnostics n=row_count;
 if n=0 then return jsonb_build_object('ok',false,'error','Item tidak ada di sesi ini'); end if;
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.opname_submit(p_token text,p_session bigint) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; s opname_sessions; belum int;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select * into s from opname_sessions where id=p_session;
 if s.id is null or s.status<>'draft' then return jsonb_build_object('ok',false,'error','Opname tidak dalam status draft'); end if;
 select count(*) into belum from opname_items where session_id=p_session and counted_qty is null;
 if belum>0 then return jsonb_build_object('ok',false,'error','Masih ada item belum dihitung','belum',belum); end if;
 update opname_sessions set status='review' where id=p_session;
 return jsonb_build_object('ok',true,'status','review');
end $$;

create or replace function public.opname_decide(p_token text,p_session bigint,p_approve boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; s opname_sessions; r text;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select role into r from app_users where id=uid;
 if r<>'admin' then return jsonb_build_object('ok',false,'error','Hanya admin yang menyetujui opname'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into s from opname_sessions where id=p_session;
 if s.id is null then return jsonb_build_object('ok',false,'error','Sesi opname tidak ada'); end if;
 if s.status='approved' then return jsonb_build_object('ok',true,'status','approved','duplikat',true); end if;
 if s.status<>'review' then return jsonb_build_object('ok',false,'error','Opname tidak dalam status review'); end if;
 if s.created_by=uid then return jsonb_build_object('ok',false,'error','Penghitung tidak boleh menyetujui hitungannya sendiri'); end if;
 if not p_approve then
   update opname_sessions set status='rejected',approved_by=uid,decided_at=now() where id=p_session;
   insert into audit_log(user_id,aksi,detail) values(uid,'opname_rejected',jsonb_build_object('session',p_session));
   return jsonb_build_object('ok',true,'status','rejected');
 end if;
 insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
  select item_id,s.location_id,counted_qty-system_qty,'opname','opname:'||p_session,uid
  from opname_items where session_id=p_session and counted_qty<>system_qty;
 update opname_sessions set status='approved',approved_by=uid,decided_at=now() where id=p_session;
 insert into audit_log(user_id,aksi,detail) values(uid,'opname_approved',jsonb_build_object('session',p_session,'lokasi',s.location_id));
 return jsonb_build_object('ok',true,'status','approved');
end $$;

grant execute on function public.opname_start(text,text),public.opname_list(text,bigint),
 public.opname_save(text,bigint,text,int),public.opname_submit(text,bigint),
 public.opname_decide(text,bigint,boolean) to anon,authenticated;

-- Perbaikan QC Pixel: pengisi tidak boleh approve, snapshot basi ditolak, daftar sesi
alter table opname_items add column if not exists counted_by bigint references app_users(id);
create or replace function public.opname_save(p_token text,p_session bigint,p_item text,p_counted int) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; s opname_sessions; n int;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select * into s from opname_sessions where id=p_session;
 if s.id is null or s.status<>'draft' then return jsonb_build_object('ok',false,'error','Opname tidak dalam status draft'); end if;
 if p_counted is null or p_counted<0 then return jsonb_build_object('ok',false,'error','Qty hitung tidak boleh negatif'); end if;
 update opname_items oi set counted_qty=p_counted,counted_by=uid from items i
  where oi.session_id=p_session and oi.item_id=i.id and i.nama=p_item;
 get diagnostics n=row_count;
 if n=0 then return jsonb_build_object('ok',false,'error','Item tidak ada di sesi ini'); end if;
 return jsonb_build_object('ok',true);
end $$;
create or replace function public.opname_decide(p_token text,p_session bigint,p_approve boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; s opname_sessions; r text; basi int;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select role into r from app_users where id=uid;
 if r<>'admin' then return jsonb_build_object('ok',false,'error','Hanya admin yang menyetujui opname'); end if;
 perform pg_advisory_xact_lock(7281);
 select * into s from opname_sessions where id=p_session;
 if s.id is null then return jsonb_build_object('ok',false,'error','Sesi opname tidak ada'); end if;
 if s.status='approved' then return jsonb_build_object('ok',true,'status','approved','duplikat',true); end if;
 if s.status<>'review' then return jsonb_build_object('ok',false,'error','Opname tidak dalam status review'); end if;
 if p_approve and (s.created_by=uid or exists(select 1 from opname_items where session_id=p_session and counted_by=uid)) then
   return jsonb_build_object('ok',false,'error','Pembuat/penghitung tidak boleh menyetujui opname ini'); end if;
 if not p_approve then
   update opname_sessions set status='rejected',approved_by=uid,decided_at=now() where id=p_session;
   insert into audit_log(user_id,aksi,detail) values(uid,'opname_rejected',jsonb_build_object('session',p_session));
   return jsonb_build_object('ok',true,'status','rejected');
 end if;
 select count(*) into basi from opname_items oi join stock_balances b
   on b.item_id=oi.item_id and b.location_id=s.location_id
  where oi.session_id=p_session and b.stok<>oi.system_qty;
 if basi>0 then return jsonb_build_object('ok',false,'error','Stok berubah sejak snapshot, opname harus diulang','item_berubah',basi); end if;
 insert into stock_ledger(item_id,location_id,qty,jenis,ref,user_id)
  select item_id,s.location_id,counted_qty-system_qty,'opname','opname:'||p_session,uid
  from opname_items where session_id=p_session and counted_qty<>system_qty;
 update opname_sessions set status='approved',approved_by=uid,decided_at=now() where id=p_session;
 insert into audit_log(user_id,aksi,detail) values(uid,'opname_approved',jsonb_build_object('session',p_session,'lokasi',s.location_id));
 return jsonb_build_object('ok',true,'status','approved');
end $$;
create or replace function public.opname_sessions_list(p_token text,p_limit int default 50) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 if auth_user(p_token) is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 return jsonb_build_object('ok',true,'sesi',(select coalesce(jsonb_agg(x),'[]') from
  (select jsonb_build_object('session_id',s.id,'lokasi',s.location_id,'status',s.status,
    'pembuat',u.nama,'waktu',s.created_at,'diputuskan',s.decided_at) x
   from opname_sessions s join app_users u on u.id=s.created_by
   order by s.id desc limit least(greatest(p_limit,1),200)) t));
end $$;
grant execute on function public.opname_sessions_list(text,int) to anon,authenticated;
