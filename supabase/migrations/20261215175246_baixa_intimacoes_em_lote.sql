-- Uma viagem ao servidor. Bloqueios em ordem estável, com resultado por ato.
-- Usa as mesmas funções e permissões da baixa individual, sem tocar em prazos.
create function public.baixar_intimacoes_lote(p_empresa text, p_itens jsonb)
returns table(recibo text, resultado text, situacao text)
language plpgsql security invoker set search_path = '' set lock_timeout = '2s'
as $$
declare
  item jsonb;
  registro public.intimacoes_pje%rowtype;
  grupo text[];
begin
  if not coalesce(public.is_empresa_member(p_empresa),false) then
    raise exception 'Acesso negado' using errcode='42501';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 25
     or (select count(distinct x->>'id') from jsonb_array_elements(p_itens) x) <> jsonb_array_length(p_itens) then
    raise exception 'Selecione de 1 a 25 intimações distintas.';
  end if;

  for item in select x from jsonb_array_elements(p_itens) x order by x->>'id' loop
    recibo := item->>'id';
    situacao := null;
    resultado := 'conferir';
    begin
      if recibo !~ '^[1-9][0-9]{0,17}$' then raise exception 'Recibo inválido'; end if;
      grupo := array[recibo] || array(select jsonb_array_elements_text(item->'recibos'));
      if exists (select 1 from public.intimacoes_pje_arquivadas_log a
                 where a.empresa_id=p_empresa and a.intimacao_id=any(grupo))
         or exists (select 1 from public.prazos_lhub p
                    where p.empresa_id=p_empresa and p.intimacao_id=any(grupo))
         or exists (select 1 from public.intimacoes_pje i
                    where i.empresa_id=p_empresa and i.id::text=any(grupo) and i.id<>recibo::bigint
                      and (item->>'so_vps'='true' or i.lida or i.status_lhub<>'pendente')) then
        return next;
        continue;
      end if;

      if item->>'so_vps'='true' then
        perform public.garantir_recibo_intimacao(p_empresa,item);
      end if;
      select i.* into registro from public.intimacoes_pje i
        where i.empresa_id=p_empresa and i.id=recibo::bigint for update;
      if found then
        situacao := coalesce(registro.status_lhub,case when registro.lida then 'cumprida' else 'pendente' end);
        if situacao='pendente' and not registro.lida and registro.arquivada_em is null
           and coalesce(registro.texto,'')=item->>'texto'
           and coalesce(nullif(registro.numero_processo_mascara,''),registro.numero_processo,'')=item->>'cnj'
           and registro.data_disponibilizacao=(item->>'data')::date then
          select b.status_lhub into strict situacao
            from public.atualizar_status_intimacao(recibo,'cumprida') b;
          if situacao='cumprida' then resultado := 'baixada'; end if;
        end if;
      end if;
    exception when others then
      -- Reverte só este ato, inclusive a eventual inclusão do recibo da VPS.
      resultado := 'erro';
      situacao := null;
    end;
    return next;
  end loop;
end;
$$;
revoke all on function public.baixar_intimacoes_lote(text,jsonb) from public,anon;
grant execute on function public.baixar_intimacoes_lote(text,jsonb) to authenticated;
