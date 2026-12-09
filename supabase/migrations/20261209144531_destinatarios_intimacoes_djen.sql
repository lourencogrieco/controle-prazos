-- Identificação da publicação por OAB, independente do responsável pela pasta.
create table public.destinatarios_intimacao_djen (
  empresa_id text not null,
  intimacao_id bigint not null references public.intimacoes_pje(id) on delete cascade,
  oabs text[] not null,
  primary key(empresa_id,intimacao_id)
);
alter table public.destinatarios_intimacao_djen enable row level security;
revoke all on public.destinatarios_intimacao_djen from public,anon,authenticated;
grant select on public.destinatarios_intimacao_djen to authenticated;
create policy destinatarios_do_escritorio on public.destinatarios_intimacao_djen for select to authenticated
using (public.is_empresa_member(empresa_id));

create view public.intimacoes_da_caixa with (security_invoker=true) as
select i.*, d.oabs as oabs_destinatarias
from public.intimacoes_com_pasta i left join public.destinatarios_intimacao_djen d
on d.intimacao_id=i.id and d.empresa_id=i.empresa_id;
revoke all on public.intimacoes_da_caixa from public,anon,authenticated;
grant select on public.intimacoes_da_caixa to authenticated,service_role;

create function public.importar_intimacoes_com_destinatarios(p_rows jsonb)
returns table(inseridas integer, atualizadas integer, ignoradas_arquivadas integer)
language plpgsql security definer set search_path='' as $$
begin
  -- O importador mantém a verificação de empresa, o arquivo e os vínculos manuais.
  return query select * from public.importar_intimacoes_pje(p_rows);
  insert into public.destinatarios_intimacao_djen(empresa_id,intimacao_id,oabs)
  select i.empresa_id,i.id,coalesce(array_agg(distinct oab order by oab) filter(where oab is not null),'{}'::text[])
  from jsonb_array_elements(p_rows) as r
  join public.intimacoes_pje i on i.empresa_id=r->>'empresa_id' and i.id::text=r->>'id'
  left join lateral jsonb_array_elements_text(case when jsonb_typeof(r->'oabs_destinatarias')='array'
    then r->'oabs_destinatarias' else '[]'::jsonb end) oab on oab in ('SP390928','SP487968','SP272305')
  where i.empresa_id='12311f74-21af-4a72-9b60-6a06399e7f87' and jsonb_typeof(r->'oabs_destinatarias')='array'
    and (auth.role()='service_role' or public.is_empresa_member(i.empresa_id))
  group by i.empresa_id,i.id
  on conflict(empresa_id,intimacao_id) do update set oabs=excluded.oabs
  where public.destinatarios_intimacao_djen.oabs is distinct from excluded.oabs;
end;
$$;
revoke all on function public.importar_intimacoes_com_destinatarios(jsonb) from public,anon;
grant execute on function public.importar_intimacoes_com_destinatarios(jsonb) to authenticated,service_role;
