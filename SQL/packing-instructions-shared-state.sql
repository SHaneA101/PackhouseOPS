-- Allow every signed-in user to read and edit the shared packing instructions
-- row without broadening access to other app_state records.
grant select, insert, update on public.app_state to authenticated;

drop policy if exists packing_instructions_shared_read on public.app_state;
create policy packing_instructions_shared_read on public.app_state
  for select to authenticated
  using (module_id = 'dashboard' and state_key = 'packingInstructions');

drop policy if exists packing_instructions_shared_insert on public.app_state;
create policy packing_instructions_shared_insert on public.app_state
  for insert to authenticated
  with check (module_id = 'dashboard' and state_key = 'packingInstructions');

drop policy if exists packing_instructions_shared_update on public.app_state;
create policy packing_instructions_shared_update on public.app_state
  for update to authenticated
  using (module_id = 'dashboard' and state_key = 'packingInstructions')
  with check (module_id = 'dashboard' and state_key = 'packingInstructions');