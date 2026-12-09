-- Rodar apenas em PostgreSQL descartável, sem schema do escritório.
\set ON_ERROR_STOP on
begin;
create schema auth;
create role anon;
create role authenticated;
create role service_role;
create function auth.uid() returns uuid language sql stable as $$
 select current_setting('teste.usuario')::uuid
$$;
create function public.is_empresa_member(empresa text) returns boolean language sql stable as $$
 select empresa = current_setting('teste.empresa')
$$;
create function public.has_empresa_role(empresa text, perfis text[]) returns boolean language sql stable as $$
 select public.is_empresa_member(empresa) and current_setting('teste.perfil') = any(perfis)
$$;
create table public.pastas(id text primary key, empresa_id text not null);
insert into public.pastas values ('A','alfa'),('B','alfa'),('C','beta');
grant select on public.pastas to authenticated;
grant usage on schema auth to authenticated;
\ir ../supabase/migrations/20261209152725_atendimentos_da_pasta.sql

set local role authenticated;
set local teste.usuario = '00000000-0000-4000-8000-000000000001';
set local teste.empresa = 'alfa';
set local teste.perfil = 'advogado';

insert into public.atendimentos_pasta (id,empresa_id,pasta_id,ocorrido_em,cliente,tipo,assunto,duracao_minutos)
values ('00000000-0000-4000-8000-000000000002','alfa','A','2026-08-01 14:30','Fictício','Reunião','Assunto A',25);
do $$
begin
 if (select count(*) from public.atendimentos_pasta where pasta_id='A' and criado_por=auth.uid()) <> 1 then raise exception 'Faltou a autoria'; end if;
 if exists(select 1 from public.atendimentos_pasta where pasta_id='B') then raise exception 'Misturou pastas'; end if;
 begin
  insert into public.atendimentos_pasta (id,empresa_id,pasta_id,ocorrido_em,cliente,tipo,assunto)
   values(gen_random_uuid(),'alfa','C',now(),'Fictício','Telefone','Pasta de terceiro');
  raise exception 'Aceitou pasta de outro escritório';
 exception when insufficient_privilege then null; end;
 if has_table_privilege('anon','public.atendimentos_pasta','select') or has_column_privilege('authenticated','public.atendimentos_pasta','criado_por','insert') then raise exception 'Privilégio indevido'; end if;
end $$;
set local teste.empresa = 'beta';
do $$begin if exists(select 1 from public.atendimentos_pasta) then raise exception 'Leitura entre escritórios'; end if; end$$;
set local teste.empresa = 'alfa';
set local teste.perfil = 'estagiario';
do $$begin
 if (select count(*) from public.atendimentos_pasta)<>1 then raise exception 'Falha na leitura autorizada'; end if;
 begin
  insert into public.atendimentos_pasta (id,empresa_id,pasta_id,ocorrido_em,cliente,tipo,assunto)
  values(gen_random_uuid(),'alfa','B',now(),'Fictício','Outro','Teste');
  raise exception 'Perfil de consulta gravou';
 exception when insufficient_privilege then null; end;
end$$;
rollback;
