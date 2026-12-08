alter table public.usuarios_empresa add column if not exists acesso_cadastros boolean not null default false;

do $$
declare
  office constant uuid := '12311f74-21af-4a72-9b60-6a06399e7f87';
  owner_id uuid;
  owner_name text;
  tbl text;
  rule text;
begin
  update public.usuarios_empresa m set acesso_cadastros=true from auth.users u
  where m.user_id=u.id and m.empresa_id=office and m.perfil='advogado' and lower(u.email)='lucca@ngadvogados.com.br';
  if not found then raise exception 'Perfil operacional não localizado'; end if;
  foreach tbl in array array['honorarios','despesas','contas_pagar','cobrancas'] loop
    rule := format('not exists (select 1 from public.usuarios_empresa m where m.user_id=(select auth.uid()) and m.empresa_id::text=%I.empresa_id::text and m.perfil=''advogado'' and m.acesso_cadastros)',tbl);
    execute format('create policy lhub_cadastros_sem_financeiro on public.%I as restrictive for all to authenticated using (%s) with check (%s)',tbl,rule,rule);
  end loop;

  select m.user_id,m.nome into strict owner_id,owner_name from public.usuarios_empresa m join auth.users u on u.id=m.user_id
  where m.empresa_id=office and lower(u.email)='lourenco@ngadvogados.com.br';
  foreach tbl in array array['prazos_lhub','tarefas_lhub'] loop
    -- Exclusive table lock lasts only until commit. Audit and backfill are atomic.
    execute format('alter table public.%I disable trigger %I',tbl,case tbl when 'prazos_lhub' then 'lhub_prazo_autoria_conclusao' else 'lhub_tarefa_autoria_conclusao' end);
    execute format($backfill$
      with atribuidos as (
        update public.%I set concluido_por=$1,concluido_nome=$2
        where empresa_id=$3::text and status in ('concluido','concluida') and concluido_por is null returning id
      )
      insert into public.audit_log(empresa_id,user_id,usuario_nome,acao,tabela,descricao)
      select $3,$1,$2,'confirmar_autoria',$4,'Autoria da baixa histórica confirmada por Lourenço. Registro ' || id from atribuidos
    $backfill$,tbl) using owner_id,owner_name,office,tbl;
    execute format('alter table public.%I enable trigger %I',tbl,case tbl when 'prazos_lhub' then 'lhub_prazo_autoria_conclusao' else 'lhub_tarefa_autoria_conclusao' end);
  end loop;
end $$;
