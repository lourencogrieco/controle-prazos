-- Run only on a fresh disposable PostgreSQL database from the repository root.
create role authenticated; create role anon;
create table public.agenda_eventos(id uuid primary key, empresa_id uuid, data date, outlook_deleted_at timestamptz);
create table public.agenda_outlook_links(id serial,empresa_id uuid,agenda_id uuid,remote_id text,sync_state text,checked_at timestamptz,sync_error text);
alter table public.agenda_eventos enable row level security;
create policy office on public.agenda_eventos to authenticated using(empresa_id=current_setting('test.office')::uuid);
grant select,update on public.agenda_eventos to authenticated;
insert into public.agenda_eventos values('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','2026-12-08',null);
insert into public.agenda_outlook_links(empresa_id,agenda_id,remote_id,sync_state)
select empresa_id,id,v.r,v.s from public.agenda_eventos cross join(values('a','ok'),('b','ok'),('c','deleted'),(null,'pending')) v(r,s);
\i supabase/migrations/20261208203032_agenda_outlook_reagendar_vinculados.sql
set role authenticated;
set test.office='00000000-0000-0000-0000-000000000002';
do $$
declare office uuid:='00000000-0000-0000-0000-000000000002'; id uuid:='00000000-0000-0000-0000-000000000001'; r jsonb;
begin
  r:=public.agenda_reagendar(office,id,'2026-12-08','2026-12-09');
  if r->>'vinculos'<>'2' or r#>>'{evento,data}'<>'2026-12-09' then raise exception 'missing receipt';end if;
  r:=public.agenda_reagendar(office,id,'2026-12-08','2026-12-10');
  if r->>'vinculos'<>'0' or r->>'evento' is not null then raise exception 'stale write';end if;
  r:=public.agenda_reagendar(office,id,'2026-12-09','2026-12-11');
  if r->>'vinculos'<>'2' then raise exception 'second move';end if;
  perform set_config('test.office','00000000-0000-0000-0000-000000000003',true);
  r:=public.agenda_reagendar(office,id,'2026-12-11','2026-12-12');
  if r->>'evento' is not null then raise exception 'RLS';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.agenda_outlook_links where move_dates=array['2026-12-08','2026-12-09','2026-12-11']::date[])<>2 then raise exception 'queue';end if;
 if (select count(*) from public.agenda_outlook_links where move_key is null)<>2 then raise exception 'ineligible';end if;
end $$;
