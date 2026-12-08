-- Executar em transação com rollback. Somente IDs sintéticos são criados/editados.
begin;
select set_config('request.jwt.claim.sub',(select id::text from auth.users where lower(email)='lucca@ngadvogados.com.br'),true);
set local role authenticated;
do $$
declare
  escritorio text := '12311f74-21af-4a72-9b60-6a06399e7f87';
  chave text;
  vinculo text;
  retorno public.prazos_lhub;
begin
  if not exists(select 1 from public.usuarios_empresa where user_id=auth.uid()
      and empresa_id::text=escritorio and perfil='advogado') then raise exception 'Perfil inválido'; end if;
  foreach vinculo in array array['Lucca Blois','Outro;Lucca Blois Rodrigues Ventura','Outro'] loop
    chave := gen_random_uuid()::text;
    insert into public.prazos_lhub(id,empresa_id,tipo,cliente,prazo,responsavel,status)
    values(chave,escritorio,'Outro','Teste transitório','2026-12-18',vinculo,'pendente');
    begin
      select * into strict retorno from public.editar_prazo_com_datas(chave,escritorio,null,'Teste transitório','Outro',
        '2026-12-21',vinculo,'pendente',null,null,null,null,null,false,'{}','2026-12-16',null,'2026-12-18',vinculo);
      if vinculo='Outro' then raise exception 'Data alterada sem vínculo'; end if;
      if (retorno.data_interna,retorno.prazo) is distinct from (date '2026-12-16',date '2026-12-21') then raise exception 'Datas incorretas'; end if;
    exception when insufficient_privilege then
      if vinculo<>'Outro' then raise; end if;
    end;
    if vinculo='Outro' then
      begin
        update public.prazos_lhub set responsavel='Lucca Blois',prazo='2026-12-22' where id=chave;
        raise exception 'Aceitou autoatribuição com edição';
      exception when insufficient_privilege then null;
      end;
    else
      begin
        perform public.editar_prazo_com_datas(chave,escritorio,null,'Teste transitório','Outro',
          '2026-12-22',vinculo,'pendente',null,null,null,null,null,false,'{}','2026-12-16',null,'2026-12-18',vinculo);
        raise exception 'Aceitou edição desatualizada';
      exception when serialization_failure then null;
      end;
      update public.prazos_lhub set status='concluido' where id=chave;
      update public.prazos_lhub set status='concluido' where id=chave;
      if not exists(select 1 from public.prazos_lhub where id=chave and concluido_por=auth.uid()) then
        raise exception 'Autoria da baixa incorreta'; end if;
    end if;
  end loop;
  if exists(select 1 from public.honorarios) or exists(select 1 from public.despesas)
     or exists(select 1 from public.cobrancas) or exists(select 1 from public.contas_pagar) then
    raise exception 'Financeiro visível'; end if;
end;
$$;
select 'OK: datas, concorrência, autoria, financeiro' as resultado;
rollback;
