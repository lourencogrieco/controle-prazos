-- Isolated job credential; no service-role key or access to other office data.
create schema if not exists ng_datajud_private;
revoke all on schema ng_datajud_private from public,anon,authenticated;
create table ng_datajud_private.jobs(token_hash text primary key,empresa_id uuid not null,enabled boolean not null default true);
revoke all on ng_datajud_private.jobs from public,anon,authenticated;
create table public.datajud_sync_state (
 pasta_id text primary key references public.pastas(id),empresa_id uuid not null,
 numero_processo text not null,status text not null check(status in ('success','not_found','error')),
 checked_at timestamptz not null default now(),last_success timestamptz,
 inserted integer not null default 0,message text not null default ''
);
alter table public.datajud_sync_state enable row level security;
revoke all on public.datajud_sync_state from anon,authenticated;
grant select on public.datajud_sync_state to authenticated;
create policy datajud_office_read on public.datajud_sync_state for select to authenticated using(public.is_empresa_member(empresa_id));

create function public.datajud_job_pastas(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare office uuid; result jsonb;
begin
 select empresa_id into office from ng_datajud_private.jobs where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and enabled;
 if office is null then raise exception 'Não autorizado' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'numero',p.numero_processo,'status',s.status,'checked_at',s.checked_at)),'[]'::jsonb) into result
 from public.pastas p left join public.datajud_sync_state s on s.pasta_id=p.id
 where p.empresa_id=office::text and length(regexp_replace(p.numero_processo,'[^0-9]','','g'))=20
 and lower(coalesce(p.status,'')) not in ('arquivada','arquivado','encerrado','encerrada');
 return result;
end $$;
revoke all on function public.datajud_job_pastas(text) from public,anon,authenticated;
grant execute on function public.datajud_job_pastas(text) to anon;

create function public.datajud_sync_pasta(p_pasta_id text,p_payload jsonb,p_token text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare office uuid; p public.pastas; m jsonb; count_new int:=0; n int; result_status text; d text;
begin
 select * into p from public.pastas where id=p_pasta_id;
 if not found then raise exception 'Pasta não encontrada'; end if;
 if p_token is not null then
  select empresa_id into office from ng_datajud_private.jobs where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and enabled;
  if office is null or p.empresa_id<>office::text then raise exception 'Não autorizado' using errcode='42501'; end if;
 elsif auth.uid() is null or not coalesce(public.is_empresa_member(p.empresa_id::uuid),false) then
  raise exception 'Não autorizado' using errcode='42501';
 end if;
 d=regexp_replace(coalesce(p.numero_processo,''),'[^0-9]','','g');
 if length(d)<>20 or d<>regexp_replace(coalesce(p_payload->>'numeroFormatado',''),'[^0-9]','','g') then raise exception 'Número da pasta mudou; consulte novamente'; end if;
 result_status=coalesce(p_payload->>'status','success');
 if result_status not in ('success','error','not_found') then raise exception 'Estado inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_pasta_id,42));
 if result_status='success' then
  if coalesce(jsonb_typeof(p_payload->'movimentos'),'null')<>'array' or jsonb_array_length(p_payload->'movimentos')>10000 or coalesce(p_payload->>'tribunal','') !~ '^api_publica_[a-z0-9]+$' then raise exception 'Resposta DataJud inválida'; end if;
  for m in select value from jsonb_array_elements(p_payload->'movimentos') loop
   if nullif(m->>'dataHora','') is null then raise exception 'Movimento sem data'; end if;
   -- Existing unique indexes plus canonical timestamp prevent replay duplication.
   -- Neither manual records nor previous movements are ever overwritten/deleted.
   insert into public.andamentos_processo(empresa_id,pasta_id,numero_processo,data_hora,nome,complemento,codigo,is_intimacao,grau,tribunal,sincronizado_em)
   values(p.empresa_id::uuid,p.id,p.numero_processo,(m->>'dataHora')::timestamptz,left(m->>'nome',2000),left(m->>'complemento',10000),(m->>'codigo')::int,coalesce((m->>'isIntimacao')::boolean,false),coalesce(m->>'grau','G1'),p_payload->>'tribunal',now())
   on conflict do nothing;
   get diagnostics n=row_count; count_new=count_new+n;
  end loop;
 end if;
 insert into public.datajud_sync_state(pasta_id,empresa_id,numero_processo,status,checked_at,last_success,inserted,message)
 values(p.id,p.empresa_id::uuid,p.numero_processo,result_status,now(),case when result_status='success' then now() end,count_new,left(coalesce(p_payload->>'message',''),500))
 on conflict(pasta_id) do update set numero_processo=excluded.numero_processo,status=excluded.status,checked_at=excluded.checked_at,last_success=coalesce(excluded.last_success,public.datajud_sync_state.last_success),inserted=excluded.inserted,message=excluded.message;
 return jsonb_build_object('ok',true,'inserted',count_new,'status',result_status);
end $$;
revoke all on function public.datajud_sync_pasta(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.datajud_sync_pasta(text,jsonb,text) to anon,authenticated;
