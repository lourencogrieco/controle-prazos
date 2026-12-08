-- Private per-user credentials and explicit export receipts; no agenda trigger/cron.
create table public.agenda_outlook_connections (
 empresa_id uuid not null references public.empresas(id),
 user_id uuid not null references auth.users(id),
 mailbox_id text not null,
 email text not null,
 calendar_id text not null,
 calendar_name text not null,
 token_box text not null,
 updated_at timestamptz not null default now(),
 primary key (empresa_id,user_id)
);
create table public.agenda_outlook_flows (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id),
 user_id uuid not null references auth.users(id),
 device_box text not null,
 expires_at timestamptz not null,
 next_poll_at timestamptz not null,
 interval_seconds integer not null default 5,
 unique (empresa_id,user_id)
);
create table public.agenda_outlook_links (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id),
 user_id uuid not null references auth.users(id),
 -- Preserve receipt when the native event is deleted; never silently cancel Outlook.
 agenda_id uuid not null,
 mailbox_id text not null,
 calendar_id text not null,
 remote_id text,
 web_link text,
 attempted boolean not null default false,
 last_hash text,
 duration_minutes integer not null default 60 check(duration_minutes in (15,30,45,60,90,120)),
 sent_at timestamptz,
 lease_token uuid,
 lease_until timestamptz,
 unique (empresa_id,user_id,agenda_id)
);
alter table public.agenda_outlook_connections enable row level security;
alter table public.agenda_outlook_flows enable row level security;
alter table public.agenda_outlook_links enable row level security;
revoke all on public.agenda_outlook_connections,public.agenda_outlook_flows,public.agenda_outlook_links from public,anon,authenticated;
grant all on public.agenda_outlook_connections,public.agenda_outlook_flows,public.agenda_outlook_links to service_role;

-- Atomic lease: concurrent clicks cannot race a Graph create. Only the authenticated
-- backend (service role) can acquire it, after checking membership and canonical event.
create function public.agenda_outlook_claim(p_empresa uuid,p_user uuid,p_agenda uuid,p_mailbox text,p_calendar text)
returns setof public.agenda_outlook_links
language plpgsql security invoker set search_path = public,pg_temp as $$
begin
 insert into public.agenda_outlook_links(empresa_id,user_id,agenda_id,mailbox_id,calendar_id)
 values(p_empresa,p_user,p_agenda,p_mailbox,p_calendar) on conflict(empresa_id,user_id,agenda_id) do nothing;
 return query update public.agenda_outlook_links set lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds'
 where empresa_id=p_empresa and user_id=p_user and agenda_id=p_agenda
 and (lease_until is null or lease_until<now()) returning *;
end; $$;
revoke all on function public.agenda_outlook_claim(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.agenda_outlook_claim(uuid,uuid,uuid,text,text) to service_role;
