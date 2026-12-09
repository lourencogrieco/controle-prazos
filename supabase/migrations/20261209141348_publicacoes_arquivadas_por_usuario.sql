create table public.publicacoes_arquivadas_usuario (
  empresa_id uuid not null,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  publicacao_id text not null check (length(publicacao_id) between 1 and 200),
  primary key (empresa_id, usuario_id, publicacao_id)
);
alter table public.publicacoes_arquivadas_usuario enable row level security;
revoke all on public.publicacoes_arquivadas_usuario from public, anon, authenticated;
grant select, insert, delete on public.publicacoes_arquivadas_usuario to authenticated;
create policy arquivo_pessoal on public.publicacoes_arquivadas_usuario
  for all to authenticated
  using (usuario_id = (select auth.uid()) and public.is_empresa_member(empresa_id))
  with check (usuario_id = (select auth.uid()) and public.is_empresa_member(empresa_id));
