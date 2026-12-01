-- Give reports@unipack.co.za full application permissions.
-- Run in the Supabase SQL Editor as a project administrator.
-- This replaces all existing roles for this account with the manager role.
-- Change target_email below if a different account should receive access.

begin;

do $$
declare
  target_email text := 'stifantonie101@gmail.com';
  target_user_id uuid;
  manager_role_id uuid;
begin
  if to_regclass('public.roles') is null
    or to_regclass('public.modules') is null
    or to_regclass('public.role_permissions') is null
    or to_regclass('public.user_roles') is null
    or to_regclass('public.profiles') is null then
    raise exception 'RBAC tables are missing. Run SQL/supabase-schema.sql first.';
  end if;

  select id
  into target_user_id
  from auth.users
  where lower(email) = lower(target_email);

  if target_user_id is null then
    raise exception 'Supabase Auth user % was not found.', target_email;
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
  into manager_role_id
  from public.roles
  where name = 'manager';

  if manager_role_id is null then
    raise exception 'The manager role is missing. Run SQL/supabase-schema.sql first.';
  end if;

  insert into public.modules (id, name) values
    ('dashboard', 'Operations Dashboard'),
    ('farmers', 'Farmers'),
    ('communications', 'Communications'),
    ('maintenance', 'Maintenance'),
    ('packing_material', 'Packing Material'),
    ('fuel', 'Fuel'),
    ('staffing', 'Staffing & Absenteeism'),
    ('qc', 'Quality Control'),
    ('history', 'History'),
    ('maintenance_limited', 'Restricted dashboard and maintenance page access')
  on conflict (id) do update set name = excluded.name;

  -- Keep the manager role fully privileged for every app module, but never
  -- give it the marker used to identify the restricted maintenance-only role.
  delete from public.role_permissions
  where role_id = manager_role_id;

  insert into public.role_permissions (role_id, module_id, action)
  select manager_role_id, m.id, a.action
  from public.modules m
  cross join (values ('view'), ('write'), ('delete')) as a(action)
  where m.id <> 'maintenance_limited';

  delete from public.user_roles
  where user_id = target_user_id;

  insert into public.user_roles (user_id, role_id)
  values (target_user_id, manager_role_id);
end;
$$;

create or replace function public.has_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid()
      and r.name = required_role
  );
$$;

revoke all on function public.has_role(text) from public;
grant execute on function public.has_role(text) to authenticated;

commit;
