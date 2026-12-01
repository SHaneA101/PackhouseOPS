insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u
cross join public.roles r
where u.email = 'user@example.com'
  and r.name = 'carton_store_manager'
on conflict do nothing;



-- Assign roles to users below.
-- Keep the Quality Control roles available in databases initialized before these roles were added.
insert into public.roles (name, description)
values
  ('qc_manager', 'Can view, update, and delete Quality Control records'),
  ('qc_technician', 'Can view and update Quality Control records')
on conflict (name) do update set description = excluded.description;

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

alter table public.roles
drop constraint if exists roles_name_check;

alter table public.roles
add constraint roles_name_check
check (
  name in (
    'manager',
    'normal_user',
    'maintenance_viewer',
    'farmer',
    'carton_store_manager',
    'carton_store_admin',
    'qc_manager',
    'qc_technician',
    'maintenance_manager'
  )
);

insert into public.roles (name, description)
values (
  'maintenance_viewer',
  'Can view the Operations Dashboard and Maintenance'
)
on conflict (name) do nothing;

insert into public.role_permissions (role_id, module_id, action)
select r.id, m.id, 'view'
from public.roles r
cross join public.modules m
where r.name = 'maintenance_viewer'
  and m.id in ('dashboard', 'maintenance')
on conflict do nothing;

insert into public.user_roles (user_id, role_id)
delete from public.user_roles ur
using auth.users u
where ur.user_id = u.id
  and lower(u.email) = lower('reports@unipack.co.za');

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u
cross join public.roles r
where lower(u.email) = lower('reports@unipack.co.za')
  and r.name = 'normal_user'
on conflict do nothing;