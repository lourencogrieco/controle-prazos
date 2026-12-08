-- A fixed-office read-only snapshot. No browser/user role may invoke it.
-- Used only by the independently authenticated backup Edge Function.
create or replace function public.legalhub_backup_snapshot()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  office constant text := '12311f74-21af-4a72-9b60-6a06399e7f87';
  result jsonb := '{}'::jsonb;
  rows jsonb;
  t record;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Acesso restrito ao backup'; end if;
  -- Every application table must remain covered; refuse new unscoped tables
  -- instead of silently omitting them or copying other offices' data.
  for t in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' order by c.relname loop
    if t.relname='empresas' then
      select coalesce(jsonb_agg(to_jsonb(e)),'[]'::jsonb) into rows from public.empresas e where e.id::text=office;
    elsif exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=t.relname and col.column_name='empresa_id') then
      execute format('select coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from public.%I r where r.empresa_id::text=$1',t.relname) into rows using office;
    else raise exception 'Tabela sem escopo de backup configurado: %',t.relname;
    end if;
    result:=result || jsonb_build_object(t.relname,rows);
  end loop;
  return jsonb_build_object(
    'version',1,'office',office,'created_at',now(),'tables',result,
    'auth_users',(select coalesce(jsonb_agg(to_jsonb(u)),'[]'::jsonb) from auth.users u where exists(select 1 from public.usuarios_empresa m where m.empresa_id::text=office and m.user_id=u.id)),
    'auth_identities',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from auth.identities i where exists(select 1 from public.usuarios_empresa m where m.empresa_id::text=office and m.user_id=i.user_id)),
    'storage_objects',(select coalesce(jsonb_agg(to_jsonb(o)),'[]'::jsonb) from storage.objects o where o.bucket_id='documentos' and o.name like office || '/%'),
    'schema_columns',(select jsonb_agg(to_jsonb(c)) from information_schema.columns c where c.table_schema='public'),
    'schema_constraints',(select jsonb_agg(jsonb_build_object('table',cl.relname,'name',co.conname,'definition',pg_catalog.pg_get_constraintdef(co.oid))) from pg_catalog.pg_constraint co join pg_catalog.pg_class cl on cl.oid=co.conrelid join pg_catalog.pg_namespace n on n.oid=cl.relnamespace where n.nspname='public'),
    'schema_functions',(select jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'definition',pg_catalog.pg_get_functiondef(p.oid),'acl',p.proacl)) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f'),
    'schema_policies',(select jsonb_agg(to_jsonb(p)) from pg_catalog.pg_policies p where p.schemaname='public'),
    'schema_migrations',(select jsonb_agg(to_jsonb(m)) from supabase_migrations.schema_migrations m)
  );
end;
$$;
revoke all on function public.legalhub_backup_snapshot() from public,anon,authenticated;
grant execute on function public.legalhub_backup_snapshot() to service_role;
