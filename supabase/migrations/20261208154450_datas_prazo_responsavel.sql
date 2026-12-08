-- Datas distintas nas solicitações nativas; os registros existentes mantêm sua data fatal.
alter table public.prazos_lhub add column data_interna date;

create function public.lhub_conferir_edicao_datas()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
  perfil text;
  nome text;
  nomes text[];
  era_responsavel boolean;
  passou_a_responsavel boolean;
  mudou_data boolean := (new.prazo, new.data_interna) is distinct from (old.prazo, old.data_interna);
  registro uuid;
begin
  if mudou_data and new.data_interna > new.prazo then
    raise exception 'A data interna deve ser anterior ou igual ao prazo final.';
  end if;
  if ator is null then return new; end if;
  select u.nome,u.perfil into nome,perfil from public.usuarios_empresa u
    where u.user_id=ator and u.empresa_id::text=old.empresa_id;
  if not found then raise exception 'Acesso negado' using errcode='42501'; end if;
  if perfil='advogado' and old.empresa_id='12311f74-21af-4a72-9b60-6a06399e7f87'
    and exists(select 1 from auth.users a where a.id=ator and lower(a.email)='lucca@ngadvogados.com.br' and a.email_confirmed_at is not null) then
    nomes := array[lower(trim(nome)), 'lucca blois', 'lucca blois rodrigues ventura'];
    select exists(select 1 from regexp_split_to_table(old.responsavel,'[;,]') x where lower(trim(x))=any(nomes)) into era_responsavel;
    select exists(select 1 from regexp_split_to_table(new.responsavel,'[;,]') x where lower(trim(x))=any(nomes)) into passou_a_responsavel;
    if not era_responsavel and (mudou_data or passou_a_responsavel) then
      raise exception 'Você precisa ser responsável por este prazo para alterar as datas.' using errcode='42501';
    end if;
  elsif new.data_interna is distinct from old.data_interna and perfil not in ('socio','socio_fundador','controller','coordenador','admin','adm') then
    raise exception 'Seu perfil não permite alterar a data interna.' using errcode='42501';
  end if;
  if mudou_data then
    begin registro:=new.id::uuid; exception when invalid_text_representation then registro:=null; end;
    insert into public.audit_log(empresa_id,user_id,usuario_nome,acao,tabela,registro_id,descricao)
    values(old.empresa_id::uuid,ator,nome,'editar','prazos_lhub',registro,
      format('Prazo %s. Data interna %s → %s. Prazo final %s → %s.',new.id,old.data_interna,new.data_interna,old.prazo,new.prazo));
  end if;
  return new;
end;
$$;
revoke all on function public.lhub_conferir_edicao_datas() from public,anon,authenticated;
create trigger lhub_conferir_datas before update of prazo,data_interna,responsavel on public.prazos_lhub
  for each row when ((old.prazo,old.data_interna,old.responsavel) is distinct from (new.prazo,new.data_interna,new.responsavel))
  execute function public.lhub_conferir_edicao_datas();

-- Mantém o cadastro original e a atualização de intimações na mesma transação.
create function public.editar_prazo_com_datas(
  p_id text,p_empresa_id text,p_pasta_id text,p_cliente text,p_tipo text,p_prazo date,
  p_responsavel text,p_status text,p_descricao text,p_intimacao_id text,p_prazo_data_base date,
  p_prazo_dias_uteis integer,p_prazo_regra text,p_prazo_calculado boolean,p_prazo_metadados jsonb,
  p_data_interna date,p_interna_anterior date,p_fatal_anterior date,p_responsavel_anterior text
) returns setof public.prazos_lhub language plpgsql security invoker set search_path='' as $$
declare
  anterior public.prazos_lhub;
begin
  select * into strict anterior from public.prazos_lhub where id=p_id and empresa_id=p_empresa_id for update;
  if (anterior.data_interna,anterior.prazo,nullif(anterior.responsavel,'')) is distinct from
     (p_interna_anterior,p_fatal_anterior,p_responsavel_anterior) then
    raise exception 'Datas ou responsáveis alterados. Reabra o prazo antes de salvar.' using errcode='40001';
  end if;
  if (p_data_interna,p_prazo) is distinct from (anterior.data_interna,anterior.prazo) then
    update public.prazos_lhub set data_interna=p_data_interna,prazo=p_prazo where id=p_id and empresa_id=p_empresa_id;
  end if;
  return query select * from public.salvar_prazo_lhub(p_id,p_empresa_id,p_pasta_id,p_cliente,p_tipo,p_prazo,
    p_responsavel,p_status,p_descricao,p_intimacao_id,p_prazo_data_base,p_prazo_dias_uteis,
    p_prazo_regra,p_prazo_calculado,p_prazo_metadados);
end;
$$;
revoke all on function public.editar_prazo_com_datas(text,text,text,text,text,date,text,text,text,text,date,integer,text,boolean,jsonb,date,date,date,text) from public,anon;
grant execute on function public.editar_prazo_com_datas(text,text,text,text,text,date,text,text,text,text,date,integer,text,boolean,jsonb,date,date,date,text) to authenticated;
