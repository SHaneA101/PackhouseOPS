-- Maintenance History schema and Manager-only delete policy for Supabase.
-- Run this in the Supabase SQL Editor as a project administrator.

begin;

create extension if not exists pgcrypto;

-- 1. Table definition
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

-- Indexes for common table queries and FK lookups
create index if not exists maintenance_history_started_at_idx
  on public.maintenance_history (started_at desc);

create index if not exists maintenance_history_equipment_started_at_idx
  on public.maintenance_history (equipment, started_at desc);

create index if not exists maintenance_history_reported_by_idx
  on public.maintenance_history (reported_by);

-- 2. Ensure RBAC module, manager role, and delete permission are configured
insert into public.modules (id, name)
values ('maintenance', 'Maintenance')
on conflict (id) do nothing;

insert into public.roles (name, description)
values ('manager', 'Full access to the application')
on conflict (name) do update set description = excluded.description;

-- Only the Manager role should hold maintenance delete permission
delete from public.role_permissions rp
using public.roles r
where rp.role_id = r.id
  and r.name <> 'manager'
  and rp.module_id = 'maintenance'
  and rp.action = 'delete';

insert into public.role_permissions (role_id, module_id, action)
select r.id, 'maintenance', 'delete'
from public.roles r
where r.name = 'manager'
on conflict do nothing;

-- 3. Helper functions used by RLS and client permission checks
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
    where ur.user_id = (select auth.uid())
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
    where ur.user_id = (select auth.uid())
      and r.name = required_role
  );
$$;

revoke all on function public.has_role(text) from public;
grant execute on function public.has_role(text) to authenticated;

-- 4. Explicit API privileges and Row Level Security
alter table public.maintenance_history enable row level security;

revoke all on table public.maintenance_history from anon;
grant select, insert, update, delete on table public.maintenance_history to authenticated;

drop policy if exists maintenance_history_read on public.maintenance_history;
create policy maintenance_history_read on public.maintenance_history
  for select to authenticated
  using ((select public.has_permission('maintenance', 'view')));

drop policy if exists maintenance_history_insert on public.maintenance_history;
create policy maintenance_history_insert on public.maintenance_history
  for insert to authenticated
  with check ((select public.has_permission('maintenance', 'write')));

drop policy if exists maintenance_history_update on public.maintenance_history;
create policy maintenance_history_update on public.maintenance_history
  for update to authenticated
  using ((select public.has_permission('maintenance', 'write')))
  with check ((select public.has_permission('maintenance', 'write')));

drop policy if exists maintenance_history_delete on public.maintenance_history;
create policy maintenance_history_delete on public.maintenance_history
  for delete to authenticated
  using (
    (select public.has_role('manager'))
    and (select public.has_permission('maintenance', 'delete'))
  );

-- 5. Updated-at trigger and deletion audit trail
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists maintenance_history_set_updated_at on public.maintenance_history;
create trigger maintenance_history_set_updated_at
  before update on public.maintenance_history
  for each row execute procedure public.set_updated_at();

do $$
begin
  if to_regclass('public.audit_log') is not null then
    execute $fn$
      create or replace function public.write_audit_log()
      returns trigger
      language plpgsql
      security definer
      set search_path = public
      as $body$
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
          (select auth.uid()), selected_module, tg_op, tg_table_name,
          coalesce(new.id, old.id),
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
        );
        return coalesce(new, old);
      end;
      $body$;
    $fn$;

    drop trigger if exists maintenance_history_delete_audit on public.maintenance_history;
    create trigger maintenance_history_delete_audit
      after delete on public.maintenance_history
      for each row execute procedure public.write_audit_log();
  end if;
end;
$$;

commit;
