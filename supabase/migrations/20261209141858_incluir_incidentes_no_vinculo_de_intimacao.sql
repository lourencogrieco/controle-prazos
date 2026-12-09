-- Inclui o CNJ cadastrado mesmo antes do primeiro andamento do incidente.
create or replace view public.intimacoes_com_pasta with (security_invoker=true) as
with processos as (
  select empresa_id, id as pasta_id, regexp_replace(numero_processo, '[^0-9]', '', 'g') as cnj
  from public.pastas
  union
  select p.empresa_id, p.id, regexp_replace(v->>'numero', '[^0-9]', '', 'g')
  from public.pastas p cross join lateral jsonb_array_elements(p.processos_vinculados) v
  where v->>'tipo' in ('Incidente', 'Recurso')
  union
  select p.empresa_id, p.id, regexp_replace(a.numero_processo, '[^0-9]', '', 'g')
  from public.andamentos_processo a
  join public.pastas p on p.id = a.pasta_id and p.empresa_id = a.empresa_id::text
), unicas as (
  select empresa_id, cnj, min(pasta_id) as pasta_id
  from processos where length(cnj) = 20
  group by empresa_id, cnj having count(*) = 1
)
select i.*, coalesce(i.pasta_id, case when not i.vinculo_automatico_bloqueado then u.pasta_id end) as pasta_id_efetiva
from public.intimacoes_pje i
left join unicas u on u.empresa_id = i.empresa_id and u.cnj =
  regexp_replace(coalesce(nullif(trim(i.numero_processo_mascara), ''), i.numero_processo), '[^0-9]', '', 'g');
