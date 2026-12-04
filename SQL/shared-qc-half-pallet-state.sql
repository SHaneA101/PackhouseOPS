-- Allow every signed-in user to view shared QC and half-pallet records.
-- Writes remain controlled by the existing app_state module permission policies.
grant select on public.app_state to authenticated;

drop policy if exists app_state_shared_qc_read on public.app_state;
create policy app_state_shared_qc_read on public.app_state
  for select to authenticated
  using (module_id = 'qc' and state_key = 'packhouseQcResults');

drop policy if exists app_state_shared_half_pallet_read on public.app_state;
create policy app_state_shared_half_pallet_read on public.app_state
  for select to authenticated
  using (module_id = 'dashboard' and state_key = 'packhouseHalfPalletSetups');
