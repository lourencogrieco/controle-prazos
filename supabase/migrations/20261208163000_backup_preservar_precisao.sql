-- Transport the snapshot as text so JS intermediaries cannot round int8 or
-- high-precision numeric values. The underlying scoped read remains unchanged.
create or replace function public.legalhub_backup_snapshot_text()
returns text language sql stable security definer set search_path='' as $$
  select public.legalhub_backup_snapshot()::text
$$;
revoke all on function public.legalhub_backup_snapshot_text() from public,anon,authenticated;
grant execute on function public.legalhub_backup_snapshot_text() to service_role;
