-- Intimações pertencem à pasta com o CNJ integral e inequívoco no escritório.
-- A associação é calculada também para publicações anteriores à criação da pasta.
alter table public.intimacoes_pje add column vinculo_automatico_bloqueado boolean not null default false;

create function public.registrar_escolha_pasta_intimacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.vinculo_automatico_bloqueado := new.pasta_id is null;
  return new;
end;
$$;
create trigger escolha_pasta_intimacao before update of pasta_id on public.intimacoes_pje
for each row execute function public.registrar_escolha_pasta_intimacao();

create view public.intimacoes_com_pasta with (security_invoker=true) as
with processos as (
  select empresa_id, id as pasta_id, regexp_replace(numero_processo, '[^0-9]', '', 'g') as cnj
  from public.pastas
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

revoke all on public.intimacoes_com_pasta from public, anon, authenticated, service_role;
grant select on public.intimacoes_com_pasta to authenticated, service_role;

alter table public.tarefas_lhub add column intimacao_id text;
create function public.conferir_origem_tarefa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.intimacao_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.intimacao_id is not distinct from old.intimacao_id
    and new.empresa_id is not distinct from old.empresa_id then return new; end if;
  if not exists (select 1 from public.intimacoes_pje i where i.id = new.intimacao_id::bigint
                 and i.empresa_id = new.empresa_id) then
    raise exception 'Intimação de origem não encontrada neste escritório.' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger conferir_origem_tarefa before insert or update of intimacao_id, empresa_id on public.tarefas_lhub
for each row execute function public.conferir_origem_tarefa();

revoke all on function public.conferir_origem_tarefa(), public.registrar_escolha_pasta_intimacao()
from public, anon, authenticated;
