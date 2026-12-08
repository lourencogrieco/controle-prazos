-- Additive metadata only. No backfill, status change, reassignment or new store.
alter table public.prazos_lhub
  add column if not exists concluido_por uuid,
  add column if not exists concluido_nome text,
  add column if not exists concluido_em timestamptz;
alter table public.tarefas_lhub
  add column if not exists concluido_por uuid,
  add column if not exists concluido_nome text,
  add column if not exists concluido_em timestamptz;

create or replace function public.lhub_registrar_autoria_conclusao()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anterior boolean := false;
  concluida boolean := coalesce(new.status in ('concluido','concluida'),false);
  ator uuid := auth.uid();
  nome text;
  registro uuid;
begin
  if tg_op = 'UPDATE' then anterior := old.status in ('concluido','concluida'); end if;
  if concluida and not coalesce(anterior,false) then
    if ator is not null then
      select u.nome into nome from public.usuarios_empresa u
        where u.user_id = ator and u.empresa_id::text = new.empresa_id::text limit 1;
      if not found then raise exception 'Usuário não pertence à empresa'; end if;
    end if;
    new.concluido_por := ator;
    new.concluido_nome := nome;
    new.concluido_em := clock_timestamp();
  elsif not concluida then
    new.concluido_por := null; new.concluido_nome := null; new.concluido_em := null;
  elsif tg_op = 'UPDATE' then
    -- Editing a concluded record or replaying a write never changes its author.
    new.concluido_por := old.concluido_por;
    new.concluido_nome := old.concluido_nome;
    new.concluido_em := old.concluido_em;
  end if;
  if concluida is distinct from coalesce(anterior,false) then
    -- Legacy IDs can be non-UUID; the existing audit column accepts UUID only.
    begin registro := new.id::uuid; exception when invalid_text_representation then registro := null; end;
    insert into public.audit_log(empresa_id,user_id,usuario_nome,acao,tabela,registro_id,descricao)
    values (new.empresa_id::uuid,ator,coalesce(nome,'Autoria não identificada'),
      case when concluida then 'concluir' else 'reabrir' end,tg_table_name,registro,
      'Registro ' || new.id || case when concluida then ': baixa confirmada' else ': reabertura; baixa anterior mantida no histórico' end);
  end if;
  return new;
end;
$$;
revoke all on function public.lhub_registrar_autoria_conclusao() from public,anon,authenticated;
create trigger lhub_prazo_autoria_conclusao before insert or update on public.prazos_lhub
  for each row execute function public.lhub_registrar_autoria_conclusao();
create trigger lhub_tarefa_autoria_conclusao before insert or update on public.tarefas_lhub
  for each row execute function public.lhub_registrar_autoria_conclusao();
