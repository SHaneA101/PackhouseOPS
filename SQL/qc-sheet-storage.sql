-- Run after supabase-schema.sql. Store JPEGs separately from shared QC results.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qc-sheets', 'qc-sheets', false, 10485760, array['image/jpeg'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists qc_sheet_upload on storage.objects;
create policy qc_sheet_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'qc-sheets'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select public.has_permission('qc', 'write'))
);

drop policy if exists qc_sheet_view on storage.objects;
create policy qc_sheet_view on storage.objects for select to authenticated
using (
  bucket_id = 'qc-sheets'
  and ((select public.has_permission('qc', 'view')) or (select public.has_permission('qc', 'write')))
);

-- Existing app_state RLS enforces module permissions. Append under the row lock
-- so parallel image saves cannot replace one another. Retry by stable result ID.
grant select, insert, update on public.app_state to authenticated;
create or replace function public.save_qc_sheet(result jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  saved jsonb;
  actor uuid := auth.uid();
begin
  if actor is null or not public.has_permission('qc', 'write') then
    raise exception 'QC write permission required';
  end if;
  if nullif(result->>'id', '') is null or jsonb_typeof(result->'sizeBreakdown') is distinct from 'object'
    or result->'sizeBreakdown' = '{}'::jsonb then
    raise exception 'Missing QC result';
  end if;
  if result ? 'sheetPath' and not exists (
    select 1 from storage.objects where bucket_id = 'qc-sheets'
      and name = result->>'sheetPath' and name = actor::text || '/' || (result->>'id') || '.jpg'
  ) then
    raise exception 'QC photo not found';
  end if;
  insert into public.app_state as state (module_id, state_key, payload, updated_by)
  values ('qc', 'packhouseQcResults', jsonb_build_array(result), actor)
  on conflict (module_id, state_key) do update set
    payload = case when state.payload @> jsonb_build_array(jsonb_build_object('id', result->>'id'))
      then state.payload else state.payload || excluded.payload end,
    updated_by = actor, updated_at = now()
  returning payload into saved;
  return saved;
end;
$$;
revoke all on function public.save_qc_sheet(jsonb) from public, anon;
grant execute on function public.save_qc_sheet(jsonb) to authenticated;
commit;
