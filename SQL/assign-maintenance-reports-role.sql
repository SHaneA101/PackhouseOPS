-- Run after supabase-schema.sql in the Supabase SQL Editor.
-- This intentionally replaces every existing role assignment for this account.
begin;

do $$
declare
  target_user_id uuid;
  restricted_role_id uuid;
begin
  select id
  into target_user_id
  from auth.users
  where lower(email) = lower('reports@unipack.co.za');

  if target_user_id is null then
    raise exception 'Supabase Auth user reports@unipack.co.za was not found';
  end if;

  insert into public.profiles (id, first_name, last_name)
  select
    id,
    raw_user_meta_data ->> 'first_name',
    raw_user_meta_data ->> 'last_name'
  from auth.users
  where id = target_user_id
  on conflict (id) do nothing;

  select id
  into restricted_role_id
  from public.roles
  where name = 'maintenance_reports';

  if restricted_role_id is null then
    raise exception 'Role maintenance_reports is missing; run supabase-schema.sql first';
  end if;

  delete from public.user_roles
  where user_id = target_user_id;

  insert into public.user_roles (user_id, role_id)
  values (target_user_id, restricted_role_id);
end;
$$;

commit;
