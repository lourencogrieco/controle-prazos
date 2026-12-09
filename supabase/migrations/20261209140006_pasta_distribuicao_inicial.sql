-- A confirmação é gravada junto com a pasta. Uma data de abertura isolada
-- não confirma uma distribuição. O histórico anterior permanece como está.
alter table public.pastas add column distribuicao_inicial jsonb;

create function public.lhub_validar_distribuicao_inicial()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  dados jsonb := new.distribuicao_inicial;
  cnj_inicial text := btrim(new.numero_processo);
  dia date;
  ator text;
begin
  if tg_op = 'UPDATE' and old.distribuicao_inicial is not null then
    if (dados->>'lawyer',dados->>'filed_on',btrim(dados->>'evidence')) is distinct from
       (old.distribuicao_inicial->>'lawyer',old.distribuicao_inicial->>'filed_on',old.distribuicao_inicial->>'evidence')
       or new.empresa_id is distinct from old.empresa_id
       or regexp_replace(cnj_inicial,'[.-]','','g') is distinct from replace(replace(old.distribuicao_inicial->>'cnj','-',''),'.','') then
      raise exception 'Esta pasta já tem distribuição confirmada. Confira o lançamento antes de alterar o processo.';
    end if;
    new.distribuicao_inicial := old.distribuicao_inicial;
    return new;
  end if;
  if dados is null then return new; end if;
  if new.empresa_id is distinct from '12311f74-21af-4a72-9b60-6a06399e7f87' then
    raise exception 'Controle de distribuições indisponível para este escritório.';
  end if;
  if auth.uid() is not null then
    select u.nome into ator from public.usuarios_empresa u
      where u.user_id=auth.uid() and u.empresa_id::text=new.empresa_id
        and u.perfil in ('socio','socio_fundador','admin','adm','controller','coordenador','advogado');
    if ator is null then raise exception 'Sem permissão para confirmar a distribuição.'; end if;
  elsif current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'Identificação obrigatória para confirmar a distribuição.';
  end if;
  if cnj_inicial ~ '^[0-9]{20}$' then
    cnj_inicial := regexp_replace(cnj_inicial,'^([0-9]{7})([0-9]{2})([0-9]{4})([0-9])([0-9]{2})([0-9]{4})$','\1-\2.\3.\4.\5.\6');
  end if;
  if coalesce(cnj_inicial,'') !~ '^[0-9]{7}-[0-9]{2}\.[0-9]{4}\.[0-9]\.[0-9]{2}\.[0-9]{4}$'
     or coalesce(dados->>'lawyer','') not in ('lourenco','jeronimo','lucca')
     or coalesce(dados->>'filed_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or length(btrim(coalesce(dados->>'evidence',''))) not between 1 and 2000
     or coalesce(btrim(new.cliente),'')='' then
    raise exception 'Informe cliente, número CNJ, data, advogado que protocolou e comprovante da distribuição.';
  end if;
  if exists (
    select 1 from public.pastas p where p.empresa_id=new.empresa_id and p.id<>new.id
      and (translate(p.numero_processo,'.-','')=translate(cnj_inicial,'.-','')
        or exists (select 1 from jsonb_array_elements(coalesce(p.processos_vinculados,'[]')) v
                   where translate(v->>'numero','.-','')=translate(cnj_inicial,'.-','')))
  ) then
    raise exception 'Já existe outra pasta para este processo. Confira a pasta antes de registrar a distribuição.';
  end if;
  dia := (dados->>'filed_on')::date;
  if dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Data de distribuição futura.'; end if;
  new.distribuicao_inicial := jsonb_build_object(
    'cnj',cnj_inicial,'client',new.cliente,'filed_on',dia,'lawyer',dados->>'lawyer',
    'evidence',btrim(dados->>'evidence'),'actor',coalesce(ator,'Integração Legal Hub'),'created',now());
  return new;
end $$;
revoke all on function public.lhub_validar_distribuicao_inicial() from public,anon,authenticated;
create trigger lhub_validar_distribuicao_inicial before insert or update of distribuicao_inicial,numero_processo,empresa_id on public.pastas
  for each row execute function public.lhub_validar_distribuicao_inicial();
create unique index pastas_distribuicao_inicial_cnj on public.pastas (empresa_id,(distribuicao_inicial->>'cnj')) where distribuicao_inicial is not null;
