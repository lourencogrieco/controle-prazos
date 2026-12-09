create table public.atendimentos_pasta (
  id uuid primary key,
  empresa_id text not null,
  pasta_id text not null references public.pastas(id) on delete cascade,
  ocorrido_em timestamp(0) without time zone not null,
  cliente text not null check (length(btrim(cliente)) between 1 and 500),
  assunto text not null check (length(btrim(assunto)) between 1 and 2000),
  tipo text not null check (tipo in ('Reunião','Telefone','E-mail','Mensagem','Outro')),
  duracao_minutos integer check (duracao_minutos between 1 and 1440),
  criado_por uuid not null default auth.uid(),
  criado_em timestamptz not null default now()
);

create index atendimentos_pasta_consulta on public.atendimentos_pasta (pasta_id, empresa_id, id);
alter table public.atendimentos_pasta enable row level security;
revoke all on public.atendimentos_pasta from public, anon, authenticated;
grant select on public.atendimentos_pasta to authenticated, service_role;
grant insert (id, empresa_id, pasta_id, ocorrido_em, cliente, assunto, tipo, duracao_minutos)
  on public.atendimentos_pasta to authenticated;

create policy atendimentos_leitura on public.atendimentos_pasta for select to authenticated
  using (public.is_empresa_member(empresa_id) and exists (
    select 1 from public.pastas p where p.id = atendimentos_pasta.pasta_id
      and p.empresa_id = atendimentos_pasta.empresa_id
  ));

create policy atendimentos_cadastro on public.atendimentos_pasta for insert to authenticated
  with check (criado_por = (select auth.uid())
    and public.has_empresa_role(empresa_id, array['socio','socio_fundador','admin','adm','controller','coordenador','advogado'])
    and exists (select 1 from public.pastas p where p.id = atendimentos_pasta.pasta_id
      and p.empresa_id = atendimentos_pasta.empresa_id));
