-- Soft exclusion keeps the native record and its audit history recoverable.
alter table public.agenda_eventos add column outlook_deleted_at timestamptz;
alter table public.agenda_eventos add column outlook_sync_at timestamptz;
alter table public.agenda_outlook_links
 add column checked_at timestamptz,
 add column missing_since timestamptz,
 add column remote_hash text,
 add column sync_state text not null default 'pending',
 add column sync_error text,
 add column sync_history jsonb not null default '[]'::jsonb;
create index agenda_outlook_pull_queue on public.agenda_outlook_links(checked_at) where remote_id is not null;

-- Apply only under the shared export/pull lease and only if the native event
-- still equals the snapshot read before checking Graph (no lost concurrent edits).
create function public.agenda_outlook_apply(p_link uuid,p_lease uuid,p_before jsonb,p_after jsonb,p_kind text,p_hash text,p_remote_hash text,p_minutes integer)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare l public.agenda_outlook_links; n public.agenda_eventos; changed integer;
begin
 if p_kind not in ('updated','deleted','restored') then raise exception 'invalid action';end if;
 select * into l from public.agenda_outlook_links where id=p_link and lease_token=p_lease and lease_until>now() for update;
 if not found then return false;end if;
 if p_kind='deleted' and exists(select 1 from public.agenda_outlook_links where empresa_id=l.empresa_id and agenda_id=l.agenda_id and user_id<>l.user_id and remote_id is not null and sync_state<>'deleted') then return false;end if;
 select * into n from public.agenda_eventos where id=l.agenda_id and empresa_id=l.empresa_id for update;
 if not found or to_jsonb(n)<>p_before then return false;end if;
 update public.agenda_eventos set
 titulo=case when p_kind='deleted' then titulo else p_after->>'titulo' end,
 data=case when p_kind='deleted' then data else (p_after->>'data')::date end,
 hora=case when p_kind='deleted' then hora else (p_after->>'hora')::time end,
 local=case when p_kind='deleted' then local else p_after->>'local' end,
 outlook_deleted_at=case when p_kind='deleted' then now() else null end,
 outlook_sync_at=now()
 where id=l.agenda_id and empresa_id=l.empresa_id returning * into n;
 get diagnostics changed=row_count;
 if changed<>1 then return false;end if;
 update public.agenda_outlook_links set last_hash=p_hash,remote_hash=p_remote_hash,duration_minutes=p_minutes,
 sync_state=case when p_kind='deleted' then 'deleted' else 'ok' end,sync_error=null,checked_at=now(),
 sync_history=sync_history||jsonb_build_array(jsonb_build_object('at',now(),'kind',p_kind,'before',p_before,'after',to_jsonb(n)))
 where id=p_link;
 return true;
end; $$;
revoke all on function public.agenda_outlook_apply(uuid,uuid,jsonb,jsonb,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.agenda_outlook_apply(uuid,uuid,jsonb,jsonb,text,text,text,integer) to service_role;

-- Existing RLS still scopes delivery to office members. Only agenda changes are added.
alter publication supabase_realtime add table public.agenda_eventos;
