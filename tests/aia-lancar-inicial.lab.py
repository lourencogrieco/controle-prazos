#!/usr/bin/env python3
"""Laboratório da função aia_lancar_inicial com Postgres descartável e dados fictícios.
Recria só as estruturas usadas pela função (pastas, clientes, chave, normalizar e o gatilho de distribuição),
aplica a migração do repositório e confere ações antigas, novas e recusas. Nada externo é acessado.
Uso: python3 tests/aia-lancar-inicial.lab.py postgresql://usuario:senha@127.0.0.1:5546/banco_descartavel"""
import hashlib
import json
import sys
from pathlib import Path

import psycopg

URL = sys.argv[1]
MIGS = [Path(__file__).resolve().parent.parent / "supabase/migrations" / n for n in (
    "20261218120000_aia_lancar_inicial_outras_acoes.sql", "20261218170000_aia_lancar_inicial_comarca_informada.sql",
    "20261218180000_aia_lancar_inicial_foro_jaboticabal.sql")]
CHAVE = "a" * 64
EMP = "12311f74-21af-4a72-9b60-6a06399e7f87"

ESTRUTURA = r"""
create extension if not exists pgcrypto;
create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';
create table public.usuarios_empresa(user_id uuid, empresa_id uuid, nome text, perfil text);
create schema aia_iniciais_priv;
create table aia_iniciais_priv.acesso(unico boolean, digest bytea);
create function aia_iniciais_priv.normalizar(text) returns text language sql immutable strict set search_path to '' as $$
 select translate(upper(regexp_replace(btrim($1),'[[:space:]]+',' ','g')),'ÁÉÍÓÚÂÊÔÃÕÇÀÜ','AEIOUAEOAOCAU') $$;
create table public.clientes_lhub(id uuid default gen_random_uuid() primary key, empresa_id uuid not null, nome text not null, tipo text default 'PJ');
create table public.pastas(id text primary key, empresa_id text not null, numero text not null, cliente text not null,
  parte_contraria text, categoria text not null, tipo_acao text, responsavel text, status text default 'ativo' not null,
  data_abertura date, area_id text, area text, cliente_id uuid, codigo_tipo int, valor_causa text, incluido_por text,
  numero_processo text, comarca text, processos_vinculados jsonb default '[]' not null, distribuicao_inicial jsonb);
"""


def cnj(seq: int, ano: int, foro: str) -> str:
    n7 = f"{seq:07d}"
    base = int(f"{n7}{ano}826{foro}00")
    dd = 98 - (base % 97)
    return f"{n7}-{dd:02d}.{ano}.8.26.{foro}"


def dados(tipo, numero, nome, reu, dia="2026-12-10"):
    return {"tipo": tipo, "cnj": numero, "dia": dia, "hora": "10:15:00", "valor": "R$ 12.345,67", "nome": nome,
            "oab": "SP390928", "evento": "Distribuído por sorteio", "reu": reu, "sha": hashlib.sha256(numero.encode()).hexdigest()}


def main():
    falhas = []
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(ESTRUTURA)
        # gatilho real de distribuição (copiado da produção) para provar compatibilidade
        c.execute(Path(__file__).with_name("aia-lancar-inicial.trigger.sql").read_text())
        c.execute("insert into aia_iniciais_priv.acesso values (true, sha256(convert_to(%s,'UTF8')))", (CHAVE,))
        for m in MIGS:
            c.execute(m.read_text())
        c.execute("alter function public.aia_lancar_inicial(jsonb, boolean) owner to postgres")  # como em produção

        def chamar(d, gravar, chave=CHAVE):
            c.execute("select set_config('request.headers', %s, false)", (json.dumps({"x-aia-iniciais": chave}),))
            return c.execute("select public.aia_lancar_inicial(%s::jsonb, %s)", (json.dumps(d), gravar)).fetchone()[0]

        def check(nome, cond, extra=""):
            print(("  OK   " if cond else "  FALHA") + " " + nome + (f" — {extra}" if extra else ""))
            if not cond:
                falhas.append(nome)

        casos = [("rra", "ESTADO DE SAO PAULO", "REPETIÇÃO DE INDÉBITO — BR/RRA", 10, "ESTADO DE SÃO PAULO", "0053"),
                 ("abono", "ESTADO DE SAO PAULO", "ABONO NO 13º", 10, "ESTADO DE SÃO PAULO", "0053"),
                 ("pensao", "Estado de São Paulo", "AÇÃO DE CONCESSÃO DE COMPLEMENTAÇÃO DE PENSÃO POR MORTE", 10, "ESTADO DE SÃO PAULO", "0465"),
                 ("descongelamento", "ESTADO DE SAO PAULO", "DESCONGELAMENTO DO TEMPO DE SERVIÇO", 10, "ESTADO DE SÃO PAULO", "0053"),
                 ("itbi", "MUNICIPIO DE SAO PAULO", "Restituição ITBI", 60, "MUNICÍPIO DE SÃO PAULO", "0053")]
        for i, (tipo, reu, acao, cod, reu_pasta, foro) in enumerate(casos, 1):
            n = cnj(1000 + i, 2026, foro)
            d = dados(tipo, n, f"CLIENTE FICTICIO {tipo.upper()}", reu)
            r = chamar(d, False)
            check(f"{tipo}: consulta sem gravar", r["status"] == "pronta" and r["acao"] == acao and r["codigo"] == cod, str(r))
            r = chamar(d, True)
            p = c.execute("select numero, tipo_acao, codigo_tipo, area, parte_contraria, distribuicao_inicial->>'cnj' from public.pastas where numero_processo=%s", (n,)).fetchone()
            check(f"{tipo}: grava pasta", r["status"] == "criada" and p[1] == acao and p[2] == cod and p[4] == reu_pasta
                  and p[0].startswith(f"{cod}/2026-") and p[5] == n, f"{r} {p}")
            r = chamar(d, False)
            check(f"{tipo}: segunda chamada reconhece a pasta", r["status"] == "ja_cadastrada", str(r))
        # numeração por código continua independente
        nums = [x[0] for x in c.execute("select numero from public.pastas order by numero").fetchall()]
        check("numeração separada por código (10/… e 60/…)", nums == ["10/2026-1", "10/2026-2", "10/2026-3", "10/2026-4", "60/2026-1"], str(nums))
        # recusas
        for nome, d, chave in [
            ("tipo desconhecido", dados("xyz", cnj(2001, 2026, "0053"), "CLIENTE FICTICIO X", "ESTADO DE SAO PAULO"), CHAVE),
            ("ITBI com réu Estado", dados("itbi", cnj(2002, 2026, "0053"), "CLIENTE FICTICIO Y", "ESTADO DE SAO PAULO"), CHAVE),
            ("abono com réu Município", dados("abono", cnj(2003, 2026, "0053"), "CLIENTE FICTICIO Z", "MUNICIPIO DE SAO PAULO"), CHAVE),
            ("chave errada", dados("abono", cnj(2004, 2026, "0053"), "CLIENTE FICTICIO W", "ESTADO DE SAO PAULO"), "b" * 64),
        ]:
            try:
                chamar(d, True, chave)
                check(f"recusa: {nome}", False, "foi aceito")
            except psycopg.Error as e:
                check(f"recusa: {nome}", True, type(e).__name__)
        total = c.execute("select count(*) from public.pastas").fetchone()[0]
        check("recusas não gravaram nada", total == 5, str(total))
        # comarca informada pela Aia (foro sem pasta anterior, ex.: Jaboticabal 0291)
        r = chamar(dados("abono", cnj(3009, 2026, "0999"), "CLIENTE FICTICIO OUTRO FORO", "ESTADO DE SAO PAULO"), False)
        check("sem comarca e foro desconhecido continua pedindo revisão", r["status"] == "revisar_comarca", str(r))
        n = cnj(3001, 2026, "0291")
        d = dados("abono", n, "CLIENTE FICTICIO JABOTICABAL", "ESTADO DE SAO PAULO")
        r = chamar(d, False)
        check("0291 sem campo comarca já sai pronta como JABOTICABAL", r["status"] == "pronta" and r["comarca"] == "JABOTICABAL", str(r))
        try:
            chamar({**d, "comarca": "Jaboticabal; drop table"}, False)
            check("comarca com caracteres inválidos é recusada", False, "aceita")
        except psycopg.Error as e:
            check("comarca com caracteres inválidos é recusada", True, type(e).__name__)
        r = chamar({**d, "comarca": "  jaboticabal "}, False)
        check("comarca informada libera a prévia (normalizada em maiúsculas)", r["status"] == "pronta" and r["comarca"] == "JABOTICABAL", str(r))
        r = chamar({**d, "comarca": "Jaboticabal"}, True)
        p = c.execute("select comarca, numero from public.pastas where numero_processo=%s", (n,)).fetchone()
        check("grava a pasta com a comarca informada", r["status"] == "criada" and p[0] == "JABOTICABAL", f"{r} {p}")
        n2 = cnj(3002, 2026, "0053")
        r = chamar({**dados("abono", n2, "CLIENTE FICTICIO CAPITAL", "ESTADO DE SAO PAULO"), "comarca": "São Paulo - Foro Central"}, False)
        check("comarca informada tem prioridade sobre a automática", r["comarca"] == "SÃO PAULO - FORO CENTRAL", str(r))
    print("\nRESULTADO:", "tudo certo" if not falhas else f"{len(falhas)} falha(s): {falhas}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()
