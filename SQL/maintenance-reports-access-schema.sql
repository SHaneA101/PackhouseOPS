-- Supabase RBAC schema for reports@unipack.co.za.
-- Run this in the Supabase SQL Editor as a project administrator.
-- It creates/updates the RBAC tables, creates a read-only restricted role,
-- then replaces this account's existing role assignments.

begin;

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  last_name text,
  display_name text generated always as (
    trim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now()
);

alter table public.roles drop constraint if exists roles_name_check;
alter table public.roles add constraint roles_name_check check (name in (
  'manager',
  'normal_user',
  'maintenance_viewer',
  'farmer',
  'carton_store_manager',
  'carton_store_admin',
  'qc_manager',
  'qc_technician',
  'maintenance_manager',
  'maintenance_reports'
));

create table if not exists public.modules (
  id text primary key,
  name text not null unique
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  module_id text not null references public.modules(id) on delete cascade,
  action text not null check (action in ('view', 'write', 'delete')),
  primary key (role_id, module_id, action)
);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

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

insert into public.roles (name, description)
values (
  'maintenance_reports',
  'Read-only access to the dashboard and maintenance pages'
)
on conflict (name) do update set description = excluded.description;

-- Replace this role's permissions instead of accumulating stale grants.
delete from public.role_permissions
where role_id = (
  select id from public.roles where name = 'maintenance_reports'
);

insert into public.role_permissions (role_id, module_id, action)
select r.id, p.module_id, 'view'
from public.roles r
cross join (
  values
    ('dashboard'),
    ('maintenance'),
    ('maintenance_limited')
) as p(module_id)
where r.name = 'maintenance_reports';

create or replace function public.has_permission(required_module text, required_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    where ur.user_id = auth.uid()
      and rp.module_id = required_module
      and rp.action = required_action
  );
$$;

revoke all on function public.has_permission(text, text) from public;
grant execute on function public.has_permission(text, text) to authenticated;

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
    raise exception 'Supabase Auth user reports@unipack.co.za was not found. Create the account, then run this schema again.';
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

  delete from public.user_roles
  where user_id = target_user_id;

  insert into public.user_roles (user_id, role_id)
  values (target_user_id, restricted_role_id);
end;
$$;

commit;
