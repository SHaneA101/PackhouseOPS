insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u
cross join public.roles r
where u.email = 'manager@example.com'
  and r.name = 'manager'
on conflict do nothing;

USER

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u
cross join public.roles r
where u.email = 'reports@unipack.co.za'
  and r.name = 'normal_user'
on conflict do nothing;

//VERIFY THE ASSIGNMENTS:

select
  u.email,
  r.name as role
from public.user_roles ur
join auth.users u on u.id = ur.user_id
join public.roles r on r.id = ur.role_id;