-- Packhouse Operations RBAC and starter domain schema for Supabase
-- Run this in Supabase SQL Editor.

create extension if not exists pgcrypto;

-- ============================================================
-- Identity and role-based access control
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  last_name text,
  display_name text generated always as (trim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name in (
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
  )),
  description text,
  created_at timestamptz not null default now()
);

-- Keep the role list current when this script is re-run on an existing project.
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

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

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

insert into public.roles (name, description) values
  ('manager', 'Full access to the application'),
  ('normal_user', 'Can view the Operations Dashboard and maintenance status'),
  ('maintenance_viewer', 'Can view the Operations Dashboard and Maintenance'),
  ('farmer', 'Can view and update Farmer planning'),
  ('carton_store_manager', 'Can view and update Packing Material and Fuel'),
  ('carton_store_admin', 'Can view and update Packing Material and Fuel'),
  ('qc_manager', 'Can view, update, and delete Quality Control records'),
  ('qc_technician', 'Can view and update Quality Control records'),
  ('maintenance_manager', 'Can view and update Maintenance'),
  ('maintenance_reports', 'Read-only access to the dashboard and maintenance pages')
on conflict (name) do update set description = excluded.description;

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
on conflict (id) do nothing;

-- Normal user: dashboard view plus dashboard data entry (for hourly bins).
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'dashboard', a.action
from public.roles r
cross join (values ('view'), ('write')) as a(action)
where r.name = 'normal_user'
on conflict do nothing;

-- Dashboard users can read shared maintenance status and dashboard alerts,
-- but cannot create or change maintenance records.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'maintenance', 'view'
from public.roles r
where r.name = 'normal_user'
on conflict do nothing;

-- Dashboard users can enter daily staffing and absenteeism totals.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'staffing', a.action
from public.roles r
cross join (values ('view'), ('write')) as a(action)
where r.name = 'normal_user'
on conflict do nothing;

insert into public.role_permissions (role_id, module_id, action)
select r.id, 'staffing', 'view'
from public.roles r
where r.name = 'maintenance_viewer'
on conflict do nothing;

-- Dashboard users can also view the shared hourly bins history.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'history', 'view'
from public.roles r
where r.name in ('normal_user', 'maintenance_viewer')
on conflict do nothing;

-- Maintenance viewer: dashboard and read-only maintenance access.
insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, 'view'
from public.roles r
cross join public.modules m
where r.name = 'maintenance_viewer'
  and m.id in ('dashboard', 'maintenance')
on conflict do nothing;

-- Farmer role: access to Farmer planning only.
insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, a.action
from public.roles r
cross join public.modules m
cross join (values ('view'), ('write')) as a(action)
where r.name = 'farmer'
  and m.id in ('farmers', 'communications')
on conflict do nothing;

-- The maintenance_limited module is a restricted-role marker, not a feature
-- permission. Exclude it from general manager access.
insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, a.action
from public.roles r
cross join public.modules m
cross join (values ('view'), ('write'), ('delete')) as a(action)
where r.name = 'manager'
  and m.id <> 'maintenance_limited'
on conflict do nothing;

delete from public.role_permissions
where role_id = (select id from public.roles where name = 'manager')
  and module_id = 'maintenance_limited';

-- Explicitly ensure the manager can use Communications.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'communications', a.action
from public.roles r
cross join (values ('view'), ('write')) as a(action)
where r.name = 'manager'
on conflict do nothing;

-- Carton Store roles: view and write only in Packing Material and Fuel.
insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, a.action
from public.roles r
join public.modules m on m.id in ('packing_material', 'fuel')
cross join (values ('view'), ('write')) as a(action)
where r.name in ('carton_store_manager', 'carton_store_admin')
on conflict do nothing;

-- Maintenance manager: access to maintenance pages only.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'maintenance', a.action
from public.roles r
cross join (values ('view'), ('write')) as a(action)
where r.name = 'maintenance_manager'
on conflict do nothing;

insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, 'view'
from public.roles r
join public.modules m on m.id in ('dashboard', 'maintenance', 'maintenance_limited')
where r.name = 'maintenance_reports'
on conflict do nothing;

-- Quality Control roles: technicians can view and enter records; managers can also delete them.
insert into public.role_permissions (role_id, module_id, action)
select r.id, 'qc', a.action
from public.roles r
cross join (values ('view'), ('write')) as a(action)
where r.name = 'qc_technician'
on conflict do nothing;

insert into public.role_permissions (role_id, module_id, action)
select r.id, 'qc', a.action
from public.roles r
cross join (values ('view'), ('write'), ('delete')) as a(action)
where r.name = 'qc_manager'
on conflict do nothing;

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

-- Create a profile whenever a new Supabase Auth user registers.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, first_name, last_name)
  values (
    new.id,
    new.raw_user_meta_data ->> 'first_name',
    new.raw_user_meta_data ->> 'last_name'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- Packing Material
-- ============================================================

create table if not exists public.packing_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default 'unit',
  reorder_level numeric(14, 3) check (reorder_level >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.packing_materials
  add column if not exists reorder_level numeric(14, 3)
  check (reorder_level >= 0);

create table if not exists public.packing_material_stock (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.packing_materials(id) on delete restrict,
  batch_no text,
  quantity numeric(14, 3) not null default 0 check (quantity >= 0),
  unit_price numeric(14, 2) not null default 0 check (unit_price >= 0),
  reorder_level numeric(14, 3) not null default 0 check (reorder_level >= 0),
  supplier text,
  received_date date,
  storage_room text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.packing_material_usage (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.packing_materials(id) on delete restrict,
  quantity numeric(14, 3) not null check (quantity > 0),
  usage_date date not null default current_date,
  storage_room text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.packing_material_wastage (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.packing_materials(id) on delete restrict,
  waste_type text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  wastage_date date not null default current_date,
  storage_room text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.prevent_negative_packing_material_stock_delete()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  remaining_quantity numeric;
begin
  perform 1
  from public.packing_materials
  where id = old.material_id
  for update;

  select
    coalesce((select sum(quantity) from public.packing_material_stock
      where material_id = old.material_id and id <> old.id), 0)
    - coalesce((select sum(quantity) from public.packing_material_usage where material_id = old.material_id), 0)
    - coalesce((select sum(quantity) from public.packing_material_wastage where material_id = old.material_id), 0)
  into remaining_quantity;

  if remaining_quantity < 0 then
    raise exception 'Cannot delete this receipt; it would leave recorded usage or wastage greater than receipts.';
  end if;
  return old;
end;
$$;

drop trigger if exists prevent_negative_packing_material_stock_delete
  on public.packing_material_stock;
create trigger prevent_negative_packing_material_stock_delete
  before delete on public.packing_material_stock
  for each row execute function public.prevent_negative_packing_material_stock_delete();

create table if not exists public.refundable_waste (
  id uuid primary key default gen_random_uuid(),
  material_id uuid references public.packing_materials(id) on delete restrict,
  supplier_or_contract_person text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  waste_date date not null default current_date,
  comment text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.packing_material_sales (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.packing_materials(id) on delete restrict,
  transaction_type text not null check (transaction_type in ('sold', 'borrowed')),
  customer_or_contract_person text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  transaction_date date not null default current_date,
  comment text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Fuel
-- ============================================================

create table if not exists public.fuel_entries (
  id uuid primary key default gen_random_uuid(),
  fuel_type text not null default 'Diesel',
  entry_date date not null default current_date,
  quantity_litres numeric(14, 3) not null check (quantity_litres > 0),
  price_per_litre numeric(14, 2) check (price_per_litre >= 0),
  supplier text,
  vehicle_or_equipment text,
  reference_no text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bins_tipped_hourly (
  id uuid primary key default gen_random_uuid(),
  record_date date not null,
  hour text not null check (hour ~ '^[0-9]{2}:[0-9]{2}$'),
  bins_tipped integer not null default 0 check (bins_tipped >= 0),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (record_date, hour)
);

create table if not exists public.staffing_daily_attendance (
  id uuid primary key default gen_random_uuid(),
  record_date date not null unique,
  workers_present integer not null default 0 check (workers_present >= 0),
  workers_absent integer not null default 0 check (workers_absent >= 0),
  packers_present integer not null default 0 check (packers_present >= 0),
  packers_absent integer not null default 0 check (packers_absent >= 0),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staffing_wage_settings (
  id smallint primary key check (id = 1),
  average_wage numeric(12, 2) not null default 38.50 check (average_wage >= 0),
  total_workers integer not null default 0 check (total_workers >= 0),
  wage_period text not null default 'hourly' check (wage_period in ('hourly', 'daily', 'weekly', 'monthly')),
  paid_days_per_period integer not null default 26 check (paid_days_per_period between 1 and 31),
  paid_hours_per_day numeric(4, 2) not null default 8 check (paid_hours_per_day > 0 and paid_hours_per_day <= 24),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);

-- Add the wage conversion settings when upgrading an existing installation.
alter table public.staffing_wage_settings
  alter column average_wage set default 38.50,
  alter column total_workers set default 0,
  add column if not exists wage_period text not null default 'hourly' check (wage_period in ('hourly', 'daily', 'weekly', 'monthly')),
  add column if not exists paid_days_per_period integer not null default 26 check (paid_days_per_period between 1 and 31),
  add column if not exists paid_hours_per_day numeric(4, 2) not null default 8 check (paid_hours_per_day > 0 and paid_hours_per_day <= 24);

-- Hourly wage is the basis for costing line stoppages (hourly wage × workers ÷ 60).
alter table public.staffing_wage_settings alter column wage_period set default 'hourly';
update public.staffing_wage_settings set wage_period = 'hourly' where id = 1;

create or replace function public.get_workforce_wage_cost_per_minute()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not (public.has_permission('maintenance', 'view') or public.has_permission('staffing', 'delete')) then null
    when s.wage_period = 'hourly' then (s.average_wage / 60) * s.total_workers
    when s.wage_period = 'daily' then (s.average_wage / (s.paid_hours_per_day * 60)) * s.total_workers
    else (s.average_wage / (s.paid_days_per_period * s.paid_hours_per_day * 60)) * s.total_workers
  end
  from public.staffing_wage_settings s
  where s.id = 1;
$$;

revoke all on function public.get_workforce_wage_cost_per_minute() from public;
grant execute on function public.get_workforce_wage_cost_per_minute() to authenticated;

create table if not exists public.maintenance_history (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  line text not null,
  equipment text not null,
  component text not null,
  status text not null check (status in ('maintenance', 'operational')),
  fault text,
  started_at timestamptz not null,
  completed_at timestamptz,
  duration_minutes integer not null default 0 check (duration_minutes >= 0),
  reported_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists maintenance_history_started_at_idx on public.maintenance_history (started_at desc);
create index if not exists maintenance_history_equipment_started_at_idx on public.maintenance_history (equipment, started_at desc);
create index if not exists maintenance_history_reported_by_idx on public.maintenance_history (reported_by);

create table if not exists public.app_state (
  id uuid primary key default gen_random_uuid(),
  module_id text not null references public.modules(id) on delete cascade,
  state_key text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now(),
  unique (module_id, state_key)
);

-- ============================================================
-- Audit log
-- ============================================================

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  module_id text references public.modules(id) on delete set null,
  action text not null,
  table_name text not null,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.modules enable row level security;
alter table public.role_permissions enable row level security;
alter table public.packing_materials enable row level security;
alter table public.packing_material_stock enable row level security;
alter table public.packing_material_usage enable row level security;
alter table public.packing_material_wastage enable row level security;
alter table public.refundable_waste enable row level security;
alter table public.packing_material_sales enable row level security;
alter table public.fuel_entries enable row level security;
alter table public.bins_tipped_hourly enable row level security;
alter table public.staffing_daily_attendance enable row level security;
alter table public.staffing_wage_settings enable row level security;
alter table public.maintenance_history enable row level security;
alter table public.app_state enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists profiles_read_authenticated on public.profiles;
create policy profiles_read_authenticated on public.profiles
  for select to authenticated using (true);

drop policy if exists roles_read_authenticated on public.roles;
create policy roles_read_authenticated on public.roles
  for select to authenticated using (true);

drop policy if exists modules_read_authenticated on public.modules;
create policy modules_read_authenticated on public.modules
  for select to authenticated using (true);

drop policy if exists materials_read on public.packing_materials;
create policy materials_read on public.packing_materials
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists materials_write on public.packing_materials;
create policy materials_write on public.packing_materials
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists materials_update on public.packing_materials;
create policy materials_update on public.packing_materials
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists materials_delete on public.packing_materials;
create policy materials_delete on public.packing_materials
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

drop policy if exists stock_read on public.packing_material_stock;
create policy stock_read on public.packing_material_stock
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists stock_insert on public.packing_material_stock;
create policy stock_insert on public.packing_material_stock
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists stock_update on public.packing_material_stock;
create policy stock_update on public.packing_material_stock
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists stock_delete on public.packing_material_stock;
create policy stock_delete on public.packing_material_stock
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

drop policy if exists usage_read on public.packing_material_usage;
create policy usage_read on public.packing_material_usage
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists usage_insert on public.packing_material_usage;
create policy usage_insert on public.packing_material_usage
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists usage_update on public.packing_material_usage;
create policy usage_update on public.packing_material_usage
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists usage_delete on public.packing_material_usage;
create policy usage_delete on public.packing_material_usage
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

drop policy if exists wastage_read on public.packing_material_wastage;
create policy wastage_read on public.packing_material_wastage
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists wastage_insert on public.packing_material_wastage;
create policy wastage_insert on public.packing_material_wastage
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists wastage_update on public.packing_material_wastage;
create policy wastage_update on public.packing_material_wastage
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists wastage_delete on public.packing_material_wastage;
create policy wastage_delete on public.packing_material_wastage
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

create or replace function public.record_packing_material_issue(
  p_material_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_notes text default null
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  available_quantity numeric;
  issue_id uuid;
begin
  if not public.has_permission('packing_material', 'write') then
    raise exception 'You do not have permission to record packing material movements.';
  end if;

  if p_movement_type is null or p_movement_type not in ('usage', 'wastage') then
    raise exception 'Movement type must be usage or wastage.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Movement quantity must be greater than zero.';
  end if;

  perform 1
  from public.packing_materials
  where id = p_material_id
  for update;

  if not found then
    raise exception 'Packing material was not found.';
  end if;

  select
    coalesce((select sum(quantity) from public.packing_material_stock where material_id = p_material_id), 0)
    - coalesce((select sum(quantity) from public.packing_material_usage where material_id = p_material_id), 0)
    - coalesce((select sum(quantity) from public.packing_material_wastage where material_id = p_material_id), 0)
  into available_quantity;

  if p_quantity > available_quantity then
    raise exception 'Cannot record % units; only % units are available.',
      p_quantity, greatest(available_quantity, 0);
  end if;

  if p_movement_type = 'usage' then
    insert into public.packing_material_usage (material_id, quantity, notes, created_by)
    values (p_material_id, p_quantity, nullif(trim(p_notes), ''), auth.uid())
    returning id into issue_id;
  else
    insert into public.packing_material_wastage (material_id, waste_type, quantity, notes, created_by)
    values (p_material_id, 'Stock write-off', p_quantity, nullif(trim(p_notes), ''), auth.uid())
    returning id into issue_id;
  end if;

  return issue_id;
end;
$$;

grant execute on function public.record_packing_material_issue(uuid, text, numeric, text) to authenticated;

drop policy if exists refundable_waste_read on public.refundable_waste;
create policy refundable_waste_read on public.refundable_waste
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists refundable_waste_insert on public.refundable_waste;
create policy refundable_waste_insert on public.refundable_waste
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists refundable_waste_update on public.refundable_waste;
create policy refundable_waste_update on public.refundable_waste
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists refundable_waste_delete on public.refundable_waste;
create policy refundable_waste_delete on public.refundable_waste
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

drop policy if exists sales_read on public.packing_material_sales;
create policy sales_read on public.packing_material_sales
  for select to authenticated using (public.has_permission('packing_material', 'view'));
drop policy if exists sales_insert on public.packing_material_sales;
create policy sales_insert on public.packing_material_sales
  for insert to authenticated with check (public.has_permission('packing_material', 'write'));
drop policy if exists sales_update on public.packing_material_sales;
create policy sales_update on public.packing_material_sales
  for update to authenticated using (public.has_permission('packing_material', 'write')) with check (public.has_permission('packing_material', 'write'));
drop policy if exists sales_delete on public.packing_material_sales;
create policy sales_delete on public.packing_material_sales
  for delete to authenticated using (public.has_permission('packing_material', 'delete'));

drop policy if exists fuel_read on public.fuel_entries;
create policy fuel_read on public.fuel_entries
  for select to authenticated using (public.has_permission('fuel', 'view'));
drop policy if exists fuel_insert on public.fuel_entries;
create policy fuel_insert on public.fuel_entries
  for insert to authenticated with check (public.has_permission('fuel', 'write'));
drop policy if exists fuel_update on public.fuel_entries;
create policy fuel_update on public.fuel_entries
  for update to authenticated using (public.has_permission('fuel', 'write')) with check (public.has_permission('fuel', 'write'));
drop policy if exists fuel_delete on public.fuel_entries;
create policy fuel_delete on public.fuel_entries
  for delete to authenticated using (public.has_permission('fuel', 'delete'));

drop policy if exists bins_read on public.bins_tipped_hourly;
create policy bins_read on public.bins_tipped_hourly
  for select to authenticated using (public.has_permission('dashboard', 'view'));
drop policy if exists bins_insert on public.bins_tipped_hourly;
create policy bins_insert on public.bins_tipped_hourly
  for insert to authenticated with check (public.has_permission('dashboard', 'write'));
drop policy if exists bins_update on public.bins_tipped_hourly;
create policy bins_update on public.bins_tipped_hourly
  for update to authenticated using (public.has_permission('dashboard', 'write'))
  with check (public.has_permission('dashboard', 'write'));
drop policy if exists bins_delete on public.bins_tipped_hourly;
create policy bins_delete on public.bins_tipped_hourly
  for delete to authenticated using (public.has_permission('dashboard', 'write'));

drop policy if exists staffing_attendance_read on public.staffing_daily_attendance;
create policy staffing_attendance_read on public.staffing_daily_attendance
  for select to authenticated using (public.has_permission('staffing', 'view'));
drop policy if exists staffing_attendance_insert on public.staffing_daily_attendance;
create policy staffing_attendance_insert on public.staffing_daily_attendance
  for insert to authenticated with check (public.has_permission('staffing', 'write'));
drop policy if exists staffing_attendance_update on public.staffing_daily_attendance;
create policy staffing_attendance_update on public.staffing_daily_attendance
  for update to authenticated using (public.has_permission('staffing', 'write'))
  with check (public.has_permission('staffing', 'write'));

drop policy if exists staffing_wage_settings_manager_read on public.staffing_wage_settings;
create policy staffing_wage_settings_manager_read on public.staffing_wage_settings
  for select to authenticated using (public.has_permission('staffing', 'delete'));
drop policy if exists staffing_wage_settings_manager_insert on public.staffing_wage_settings;
create policy staffing_wage_settings_manager_insert on public.staffing_wage_settings
  for insert to authenticated with check (public.has_permission('staffing', 'delete'));
drop policy if exists staffing_wage_settings_manager_update on public.staffing_wage_settings;
create policy staffing_wage_settings_manager_update on public.staffing_wage_settings
  for update to authenticated using (public.has_permission('staffing', 'delete'))
  with check (public.has_permission('staffing', 'delete'));

grant select, insert, update, delete on public.maintenance_history to authenticated;

drop policy if exists maintenance_history_read on public.maintenance_history;
create policy maintenance_history_read on public.maintenance_history
  for select to authenticated using ((select public.has_permission('maintenance', 'view')));
drop policy if exists maintenance_history_insert on public.maintenance_history;
create policy maintenance_history_insert on public.maintenance_history
  for insert to authenticated with check ((select public.has_permission('maintenance', 'write')));
drop policy if exists maintenance_history_update on public.maintenance_history;
create policy maintenance_history_update on public.maintenance_history
  for update to authenticated using ((select public.has_permission('maintenance', 'write')))
  with check ((select public.has_permission('maintenance', 'write')));
drop policy if exists maintenance_history_delete on public.maintenance_history;
create policy maintenance_history_delete on public.maintenance_history
  for delete to authenticated using (
    (select public.has_role('manager'))
    and (select public.has_permission('maintenance', 'delete'))
  );

drop policy if exists app_state_read on public.app_state;
create policy app_state_read on public.app_state
  for select to authenticated using (public.has_permission(module_id, 'view'));
drop policy if exists app_state_insert on public.app_state;
create policy app_state_insert on public.app_state
  for insert to authenticated with check (public.has_permission(module_id, 'write'));
drop policy if exists app_state_update on public.app_state;
create policy app_state_update on public.app_state
  for update to authenticated using (public.has_permission(module_id, 'write'))
  with check (public.has_permission(module_id, 'write'));

grant select on public.app_state to authenticated;

drop policy if exists app_state_shared_qc_read on public.app_state;
create policy app_state_shared_qc_read on public.app_state
  for select to authenticated
  using (module_id = 'qc' and state_key = 'packhouseQcResults');

drop policy if exists app_state_shared_half_pallet_read on public.app_state;
create policy app_state_shared_half_pallet_read on public.app_state
  for select to authenticated
  using (module_id = 'dashboard' and state_key = 'packhouseHalfPalletSetups');

drop policy if exists audit_read_manager on public.audit_log;
create policy audit_read_manager on public.audit_log
  for select to authenticated using (public.has_permission('dashboard', 'view'));

-- ============================================================
-- Timestamps and audit trigger
-- ============================================================

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles for each row execute procedure public.set_updated_at();
drop trigger if exists materials_set_updated_at on public.packing_materials;
create trigger materials_set_updated_at before update on public.packing_materials for each row execute procedure public.set_updated_at();
drop trigger if exists stock_set_updated_at on public.packing_material_stock;
create trigger stock_set_updated_at before update on public.packing_material_stock for each row execute procedure public.set_updated_at();
drop trigger if exists fuel_set_updated_at on public.fuel_entries;
create trigger fuel_set_updated_at before update on public.fuel_entries for each row execute procedure public.set_updated_at();
drop trigger if exists bins_set_updated_at on public.bins_tipped_hourly;
create trigger bins_set_updated_at before update on public.bins_tipped_hourly for each row execute procedure public.set_updated_at();
drop trigger if exists staffing_attendance_set_updated_at on public.staffing_daily_attendance;
create trigger staffing_attendance_set_updated_at before update on public.staffing_daily_attendance for each row execute procedure public.set_updated_at();
drop trigger if exists maintenance_history_set_updated_at on public.maintenance_history;
create trigger maintenance_history_set_updated_at before update on public.maintenance_history for each row execute procedure public.set_updated_at();

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_module text;
begin
  selected_module := case
    when tg_table_name like 'fuel_%' then 'fuel'
    when tg_table_name like 'packing_material_%' or tg_table_name in ('packing_materials', 'refundable_waste') then 'packing_material'
    when tg_table_name = 'maintenance_history' then 'maintenance'
    else null
  end;

  insert into public.audit_log (user_id, module_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(), selected_module, tg_op, tg_table_name,
    coalesce(new.id, old.id),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists stock_audit on public.packing_material_stock;
create trigger stock_audit after insert or update or delete on public.packing_material_stock for each row execute procedure public.write_audit_log();
drop trigger if exists usage_audit on public.packing_material_usage;
create trigger usage_audit after insert or update or delete on public.packing_material_usage for each row execute procedure public.write_audit_log();
drop trigger if exists wastage_audit on public.packing_material_wastage;
create trigger wastage_audit after insert or update or delete on public.packing_material_wastage for each row execute procedure public.write_audit_log();
drop trigger if exists refundable_waste_audit on public.refundable_waste;
create trigger refundable_waste_audit after insert or update or delete on public.refundable_waste for each row execute procedure public.write_audit_log();
drop trigger if exists sales_audit on public.packing_material_sales;
create trigger sales_audit after insert or update or delete on public.packing_material_sales for each row execute procedure public.write_audit_log();
drop trigger if exists fuel_audit on public.fuel_entries;
create trigger fuel_audit after insert or update or delete on public.fuel_entries for each row execute procedure public.write_audit_log();
drop trigger if exists maintenance_history_delete_audit on public.maintenance_history;
create trigger maintenance_history_delete_audit after delete on public.maintenance_history for each row execute procedure public.write_audit_log();

-- ============================================================
-- First-time setup reminder
-- ============================================================
-- After creating users in Supabase Auth, assign roles manually, for example:
--
-- insert into public.user_roles (user_id, role_id)
-- select '<AUTH_USER_UUID>', id from public.roles where name = 'manager';
--
-- or:
-- insert into public.user_roles (user_id, role_id)
-- select '<AUTH_USER_UUID>', id from public.roles where name = 'carton_store_admin';
--
-- Convenient assignment by email after registering the first account:
-- insert into public.user_roles (user_id, role_id)
-- select u.id, r.id
-- from auth.users u cross join public.roles r
-- where u.email = 'your-email@example.com' and r.name = 'manager';
