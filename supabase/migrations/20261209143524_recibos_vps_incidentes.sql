-- Consulta o destino mesmo quando a API PJe ainda não entregou a cópia do ato.
create function public.destinos_recibos_djen(p_empresa text, p_recibos jsonb)
returns table (id text, pasta_id text, arquivado boolean)
language sql stable security invoker set search_path = '' as $$
with processos as (
  select empresa_id, id as pasta_id, regexp_replace(numero_processo, '[^0-9]', '', 'g') as cnj
  from public.pastas where empresa_id = p_empresa
  union
  select p.empresa_id, p.id, regexp_replace(v->>'numero', '[^0-9]', '', 'g')
  from public.pastas p cross join lateral jsonb_array_elements(p.processos_vinculados) v
  where p.empresa_id = p_empresa and v->>'tipo' in ('Incidente', 'Recurso')
  union
  select p.empresa_id, p.id, regexp_replace(a.numero_processo, '[^0-9]', '', 'g')
  from public.andamentos_processo a
  join public.pastas p on p.id = a.pasta_id and p.empresa_id = a.empresa_id::text where p.empresa_id = p_empresa
), unicas as (
  select empresa_id, cnj, min(pasta_id) as pasta_id
  from processos where length(cnj) = 20
  group by empresa_id, cnj having count(*) = 1
)
, recibos as (
  select r.id, r.cnj from jsonb_to_recordset(p_recibos) as r(id text, cnj text)
  where public.is_empresa_member(p_empresa) and r.id ~ '^[0-9]{1,18}$'
)
select r.id, case when i.id is not null then i.pasta_id_efetiva else u.pasta_id end,
       (a.intimacao_id is not null or coalesce(i.status_lhub = 'arquivada', false))
from recibos r
left join public.intimacoes_com_pasta i on i.empresa_id = p_empresa and i.id = r.id::bigint
left join public.intimacoes_pje_arquivadas_log a on a.empresa_id = p_empresa and a.intimacao_id = r.id
left join unicas u on u.empresa_id = p_empresa and u.cnj = r.cnj;
$$;
revoke all on function public.destinos_recibos_djen(text,jsonb) from public,anon;
grant execute on function public.destinos_recibos_djen(text,jsonb) to authenticated;

create function public.garantir_recibo_intimacao(p_empresa text,p_item jsonb)
returns void language sql volatile security invoker set search_path='' as $$
  insert into public.intimacoes_pje(id,empresa_id,data_disponibilizacao,numero_processo,numero_processo_mascara,
    texto,sigla_tribunal,tipo_comunicacao,nome_orgao,tipo_documento,nome_classe,link,status_lhub,lida)
  select (p_item->>'id')::bigint,p_empresa,(p_item->>'data')::date,regexp_replace(p_item->>'cnj','[^0-9]','','g'),
         p_item->>'cnj',p_item->>'texto',p_item->>'tribunal',p_item->>'tipo',p_item->>'orgao',
         p_item->>'documento',p_item->>'classe',p_item->>'link','pendente',false
  where public.is_empresa_member(p_empresa) and p_item->>'id' ~ '^[0-9]{1,18}$'
    and not exists (select 1 from public.intimacoes_pje_arquivadas_log where empresa_id=p_empresa and intimacao_id=p_item->>'id')
  on conflict (id) do nothing;
$$;
revoke all on function public.garantir_recibo_intimacao(text,jsonb) from public,anon;
grant execute on function public.garantir_recibo_intimacao(text,jsonb) to authenticated;
