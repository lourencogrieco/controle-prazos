#!/usr/bin/env bash
# Cria exclusivamente um cluster descartável, sem TCP e sem usar a configuração do escritório.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGDATABASE PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGUSER PGPORT PGOPTIONS
lab=$(mktemp -d /tmp/lhub-lote.XXXXXXXX)
trap 'pg_ctl -D "$lab/db" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$lab"' EXIT
initdb -U laboratorio -A trust -D "$lab/db" --no-locale -E UTF8 >/dev/null
pg_ctl -D "$lab/db" -l "$lab/pg.log" -o "-k $lab -h ''" -w start >/dev/null
sql() { psql -X -qAt -h "$lab" -U laboratorio -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon;
create role authenticated;
create function is_empresa_member(text) returns boolean language sql as $$select $1='teste'$$;
create table intimacoes_pje(id bigint primary key,empresa_id text not null,data_disponibilizacao date not null,
 numero_processo text,numero_processo_mascara text,texto text,sigla_tribunal text,tipo_comunicacao text,nome_orgao text,
 tipo_documento text,nome_classe text,link text,status_lhub text,lida boolean default false,arquivada_em timestamptz);
create table intimacoes_pje_arquivadas_log(empresa_id text,intimacao_id text,arquivada_em timestamptz,
 numero_processo text,sigla_tribunal text,data_disponibilizacao date,primary key(empresa_id,intimacao_id));
create table prazos_lhub(empresa_id text,intimacao_id text);
alter table intimacoes_pje enable row level security;
create policy membro on intimacoes_pje for all to authenticated using(is_empresa_member(empresa_id));
grant select, insert, update on intimacoes_pje to authenticated;
grant select on intimacoes_pje_arquivadas_log,prazos_lhub to authenticated;
create function exemplos(de int,ate int) returns jsonb language sql as $$
 select jsonb_agg(jsonb_build_object('id',n::text,'data','2099-03-10','texto','Ato '||n,
 'cnj','1234567-89.2099.8.26.0000','so_vps',true,'recibos',jsonb_build_array(n::text))) from generate_series(de,ate)n
$$;
SQL
sed -n '/^create or replace function public.atualizar_status_intimacao(/,/^grant execute on function public.atualizar_status_intimacao/p' supabase/migrations/20260425182640_importacao_intimacoes_preserva_status.sql | sql
sed -n '/^create function public.garantir_recibo_intimacao(/,$p' supabase/migrations/20261209143524_recibos_vps_incidentes.sql | sql
sql -f supabase/migrations/20261215175246_baixa_intimacoes_em_lote.sql
sql <<'SQL'
insert into intimacoes_pje(id,empresa_id,data_disponibilizacao,texto,numero_processo,status_lhub)
 values(26,'teste','2099-03-10','Mudou','1234567-89.2099.8.26.0000','pendente'),
 (27,'teste','2099-03-10','Ato 27','1234567-89.2099.8.26.0000','prazo_agendado'),
 (28,'outra','2099-03-10','Ato 28','1234567-89.2099.8.26.0000','pendente'),
 (31,'teste','2099-03-10','Ato 31','1234567-89.2099.8.26.0000','pendente');
insert into intimacoes_pje_arquivadas_log(empresa_id,intimacao_id) values ('teste','29');
insert into prazos_lhub values ('teste','30');
set role authenticated;
do $$
declare n integer; itens jsonb;
begin
 if has_function_privilege('anon','public.baixar_intimacoes_lote(text,jsonb)','execute') then raise exception 'anon'; end if;
 select count(*) into n from baixar_intimacoes_lote('teste',exemplos(1,25)) where resultado='baixada';
 if n<>25 then raise exception 'esperadas 25, vieram %',n; end if;
 select count(*) into n from baixar_intimacoes_lote('teste',exemplos(1,25)) where resultado='baixada';
 if n<>0 then raise exception 'baixa repetida'; end if;
 itens:=jsonb_set(exemplos(26,33),'{5,so_vps}','false');
 itens:=jsonb_set(itens,'{6,data}','"data inválida"');
 select count(*) into n from baixar_intimacoes_lote('teste',itens) where resultado='baixada';
 if n<>2 or (select count(*) from intimacoes_pje where lida)<>27 or
    (select count(*) from intimacoes_pje where id between 29 and 32)<>1 or
    (select count(*) from prazos_lhub)<>1 then raise exception 'falha parcial'; end if;
 begin perform baixar_intimacoes_lote('outra',exemplos(1,1));raise exception 'acesso indevido';
 exception when insufficient_privilege then null; end;
 begin perform baixar_intimacoes_lote('teste',exemplos(1,26));raise exception 'limite ignorado' using errcode='22000';
 exception when raise_exception then null; end;
end $$;
SQL
for i in 1 2; do
 sql -c "set role authenticated;select count(*) from baixar_intimacoes_lote('teste',exemplos(40,64)) where resultado='baixada'" >"$lab/$i" &
 if [[ $i == 1 ]]; then primeiro=$!; else segundo=$!; fi
done
wait "$primeiro"; wait "$segundo"
[[ "$(cat "$lab/1" "$lab/2"|sort -n|tr '\n' ' ')" == '0 25 ' ]]
echo 'OK: PostgreSQL isolado, 25 baixas, repetição, conflitos, arquivo, prazo, acesso, limite e concorrência.'
