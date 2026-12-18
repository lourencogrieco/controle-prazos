-- Aia: permite informar a comarca no lançamento (campo "comarca" em p_dados), para foros sem pasta anterior
-- no Legal Hub (ex.: Jaboticabal, .8.26.0291). Sem o campo, continua o preenchimento automático.
CREATE OR REPLACE FUNCTION public.aia_lancar_inicial(p_dados jsonb, p_gravar boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '3s'
AS $function$
declare
  chave text := current_setting('request.headers',true)::jsonb->>'x-aia-iniciais';
  empresa constant text := '12311f74-21af-4a72-9b60-6a06399e7f87';
  area_pub constant text := '30ffadf6-ce0b-4e1d-92f3-8ab9f3aa592d';
  area_trib constant text := '21398017-6167-4d0c-925a-4677e0d0e0fb';
  dono constant text := 'Lourenço Grieco Neto';
  cnj text; dig text; dia date; hora text; v_nome text; valor text; acao text; foro text;
  prova text; identificador uuid; candidatas text[]; ids uuid[]; pasta public.pastas%rowtype;
  num text; prefixo text; situacao text;
  v_area_id text; v_area text; v_codigo int; reu_eproc text; reu_pasta text;
begin
  if chave is null or length(chave)<>64 or not exists (
    select from aia_iniciais_priv.acesso where digest=sha256(convert_to(chave,'UTF8'))
  ) then raise insufficient_privilege using message='Acesso negado'; end if;
  cnj := p_dados->>'cnj';
  dig := translate(cnj,'-.','');
  v_nome := upper(btrim(p_dados->>'nome'));
  hora := p_dados->>'hora';
  valor := p_dados->>'valor';
  -- Catálogo: tipo → (ação, área, código, réu como vem no eproc, réu gravado na pasta)
  select c.acao, c.area_id, c.area, c.codigo, c.reu_eproc, c.reu_pasta
    into acao, v_area_id, v_area, v_codigo, reu_eproc, reu_pasta
  from (values
    ('rra',  'REPETIÇÃO DE INDÉBITO — BR/RRA',                          area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('base', 'BR NA BASE DE CÁLCULO',                                    area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('prev', 'RESTITUIÇÃO DE CONTRIBUIÇÃO PREVIDENCIÁRIA',               area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('abono','ABONO NO 13º',                                             area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('pensao','AÇÃO DE CONCESSÃO DE COMPLEMENTAÇÃO DE PENSÃO POR MORTE', area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('descongelamento','DESCONGELAMENTO DO TEMPO DE SERVIÇO',           area_pub,  'Direito Público', 10, 'ESTADO DE SAO PAULO',    'ESTADO DE SÃO PAULO'),
    ('itbi', 'Restituição ITBI',                                         area_trib, 'Tributário',      60, 'MUNICIPIO DE SAO PAULO', 'MUNICÍPIO DE SÃO PAULO')
  ) as c(tipo, acao, area_id, area, codigo, reu_eproc, reu_pasta)
  where c.tipo = p_dados->>'tipo';
  if not coalesce(
    acao is not null and cnj ~ '^[0-9]{7}-[0-9]{2}\.[0-9]{4}\.8\.26\.[0-9]{4}$'
    and right(cnj,4)<>'0000' and p_dados->>'dia' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$'
    and valor ~ '^R\$ [0-9]{1,3}(\.[0-9]{3}){0,3},[0-9]{2}$' and valor<>'R$ 0,00'
    and length(v_nome) between 5 and 180 and v_nome ~ '^[A-ZÀ-Ü][A-ZÀ-Ü ''-]+ [A-ZÀ-Ü ''-]+$'
    and p_dados->>'oab'='SP390928' and p_dados->>'evento'='Distribuído por sorteio'
    and aia_iniciais_priv.normalizar(p_dados->>'reu')=reu_eproc and p_dados->>'sha' ~ '^[0-9a-f]{64}$'
    ,false) then raise exception 'Comprovante ou classificação inválida'; end if;
  dia := (p_dados->>'dia')::date;
  if to_char(dia,'YYYY')<>substr(dig,10,4) or dia>(now() at time zone 'America/Sao_Paulo')::date
     or mod((left(dig,7)||substr(dig,10)||substr(dig,8,2))::numeric,97)<>1
  then raise exception 'Verificar data ou CNJ'; end if;
  if p_gravar then
    lock table public.clientes_lhub, public.pastas in share row exclusive mode;
  end if;
  select array_agg(p.id) into candidatas from public.pastas p where p.empresa_id=empresa
    and (regexp_replace(p.numero_processo,'[^0-9]','','g') like '%'||dig||'%'
      or regexp_replace(p.processos_vinculados::text,'[^0-9]','','g') like '%'||dig||'%'
      or regexp_replace(p.distribuicao_inicial->>'cnj','[^0-9]','','g')=dig);
  if cardinality(candidatas)>1 then return jsonb_build_object('status','revisar_multiplas_pastas'); end if;
  if cardinality(candidatas)=1 then
    select * into strict pasta from public.pastas where id=candidatas[1] and empresa_id=empresa;
    situacao := case when pasta.status='ativo' and translate(pasta.numero_processo,'.-','')=dig
      and aia_iniciais_priv.normalizar(pasta.cliente)=aia_iniciais_priv.normalizar(v_nome)
      and pasta.tipo_acao=acao and pasta.codigo_tipo=v_codigo and pasta.area_id=v_area_id
      and pasta.distribuicao_inicial->>'lawyer'='lourenco'
      and pasta.distribuicao_inicial->>'filed_on'=dia::text
      and pasta.distribuicao_inicial->>'cnj'=cnj
      then 'ja_cadastrada' else 'revisar_vinculo_ou_distribuicao' end;
    return jsonb_build_object('status',situacao,'pasta',pasta.numero);
  end if;
  select array_agg(c.id) into ids from public.clientes_lhub c where c.empresa_id=empresa::uuid
    and aia_iniciais_priv.normalizar(c.nome)=aia_iniciais_priv.normalizar(v_nome);
  if cardinality(ids)>1 or exists (select from public.clientes_lhub c where c.id=ids[1] and c.tipo is distinct from 'PF')
  then return jsonb_build_object('status','revisar_cliente'); end if;
  identificador := ids[1];
  -- Comarca informada pela Aia tem prioridade; sem ela, mantém o preenchimento automático.
  foro := nullif(upper(regexp_replace(btrim(coalesce(p_dados->>'comarca','')),'[[:space:]]+',' ','g')),'');
  if foro is not null and foro !~ '^[A-ZÀ-Ü][A-ZÀ-Ü '' -]{1,79}$' then
    raise exception 'Comarca inválida: use só letras, espaços, hífen ou apóstrofo';
  end if;
  if foro is not null then null;
  elsif right(cnj,4) in ('0465','0053') then foro := 'SÃO PAULO - CAPITAL';
  else
    select min(p.comarca) into foro from public.pastas p where p.empresa_id=empresa
      and right(p.numero_processo,10)='.8.26.'||right(cnj,4) and p.comarca ~ '^[A-ZÀ-Ü -]{3,80}$'
      group by p.empresa_id having count(distinct p.comarca)=1;
  end if;
  if foro is null then return jsonb_build_object('status','revisar_comarca'); end if;
  if not p_gravar or p_gravar is null then
    return jsonb_build_object('status','pronta','comarca',foro,'novo_cliente',identificador is null,
      'acao',acao,'area',v_area,'codigo',v_codigo);
  end if;
  if identificador is null then
    insert into public.clientes_lhub(empresa_id,nome,tipo) values(empresa::uuid,v_nome,'PF') returning id into identificador;
  end if;
  prefixo := v_codigo::text||'/'||to_char(dia,'YYYY')||'-';
  select prefixo||(coalesce(max(split_part(p.numero,'-',2)::int),0)+1)::text into num
    from public.pastas p where p.empresa_id=empresa and p.numero ~ ('^'||prefixo||'[0-9]+$');
  prova := 'Aia · eproc TJSP · Distribuído por sorteio em '||to_char(dia,'DD/MM/YYYY')||' às '||
     hora||' · SP390928 · '||cnj||' · SHA256 '||(p_dados->>'sha');
  insert into public.pastas(id,empresa_id,numero,cliente,cliente_id,parte_contraria,categoria,tipo_acao,
    responsavel,status,data_abertura,area_id,area,codigo_tipo,valor_causa,incluido_por,numero_processo,comarca,distribuicao_inicial)
  values(gen_random_uuid()::text,empresa,num,v_nome,identificador,reu_pasta,'CONTENCIOSO JUDICIAL',
    acao,dono,'ativo',dia,v_area_id,v_area,v_codigo,valor,dono,cnj,foro,
    jsonb_build_object('lawyer','lourenco','filed_on',dia,'evidence',prova)) returning * into pasta;
  if pasta.distribuicao_inicial->>'cnj' is distinct from cnj then raise exception 'Distribuição não confirmada'; end if;
  return jsonb_build_object('status','criada','pasta',num);
end $function$;
