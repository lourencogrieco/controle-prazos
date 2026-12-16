-- Valores inteiros em centavos. Fotografias importadas só pelo servidor.
create table public.financeiro_posicoes (
  empresa_id uuid not null references public.empresas(id),
  corte date not null,
  corrente bigint not null,
  fundo bigint not null,
  abertura bigint not null,
  diferenca bigint not null,
  aportes jsonb not null check (jsonb_typeof(aportes) = 'array'),
  come_cotas jsonb not null check (jsonb_typeof(come_cotas) = 'array'),
  fora jsonb not null check (jsonb_typeof(fora) = 'object'),
  primary key (empresa_id, corte)
);
alter table public.financeiro_posicoes enable row level security;
revoke all on public.financeiro_posicoes from public, anon, authenticated;
grant select on public.financeiro_posicoes to authenticated;
create policy posicoes_financeiro_leitura on public.financeiro_posicoes for select to authenticated
using (public.is_empresa_member(empresa_id) and exists (
  select 1 from public.usuarios_empresa u
  where u.empresa_id = financeiro_posicoes.empresa_id and u.user_id = (select auth.uid())
    and u.perfil in ('admin','adm','socio_fundador','socio','financeiro')
));
