-- Apply to existing Supabase projects to let regular dashboard users read
-- shared maintenance status and alerts. This does not grant maintenance writes.
begin;

do $$
declare
  normal_user_role_id uuid;
begin
  select id
  into normal_user_role_id
  from public.roles
  where name = 'normal_user';

  if normal_user_role_id is null then
    raise exception 'Role normal_user is missing; run supabase-schema.sql first';
  end if;

  if not exists (
    select 1
    from public.modules
    where id = 'maintenance'
  ) then
    raise exception 'Module maintenance is missing; run supabase-schema.sql first';
  end if;

  insert into public.role_permissions (role_id, module_id, action)
  values (normal_user_role_id, 'maintenance', 'view')
  on conflict do nothing;
end;
$$;

commit;
