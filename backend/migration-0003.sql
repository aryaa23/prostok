
create or replace function public.change_pin(p_token text,p_pin_lama text,p_pin_baru text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare uid bigint; u app_users;
begin
 uid:=auth_user(p_token);
 if uid is null then return jsonb_build_object('ok',false,'error','Sesi tidak valid'); end if;
 select * into u from app_users where id=uid;
 if u.pin_hash is null or u.pin_hash<>extensions.crypt(p_pin_lama,u.pin_hash) then
   return jsonb_build_object('ok',false,'error','PIN lama salah'); end if;
 if p_pin_baru !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok',false,'error','PIN baru 4-8 digit angka'); end if;
 update app_users set pin_hash=extensions.crypt(p_pin_baru,extensions.gen_salt('bf')) where id=uid;
 delete from sessions where user_id=uid and token_hash<>extensions.encode(extensions.digest(p_token,'sha256'),'hex');
 return jsonb_build_object('ok',true);
end $$;
grant execute on function public.change_pin(text,text,text) to anon,authenticated;
