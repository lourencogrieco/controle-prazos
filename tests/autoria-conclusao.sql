-- Runs only in an isolated local PostgreSQL database with synthetic fixtures.
create schema auth;
DO $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if; if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.actor',true),'')::uuid$$;
create table public.usuarios_empresa(empresa_id uuid,user_id uuid,nome text);
create table public.audit_log(empresa_id uuid,user_id uuid,usuario_nome text,acao text,tabela text,registro_id uuid,descricao text);
create table public.prazos_lhub(id text primary key,empresa_id text,status text,responsavel text);
create table public.tarefas_lhub(like public.prazos_lhub including all);
insert into public.usuarios_empresa values
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000001','Pessoa Um'),
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002','Pessoa Dois');
insert into public.prazos_lhub values('old','00000000-0000-0000-0000-000000000010','concluido','Pessoa Um;Pessoa Dois');
\ir ../supabase/migrations/20261208120000_autoria_conclusao.sql
DO $$begin
 if exists(select 1 from public.prazos_lhub where concluido_por is not null or concluido_em is not null) then raise exception 'Não pode inventar autoria antiga'; end if;
end$$;
select set_config('fixture.actor','00000000-0000-0000-0000-000000000002',false);
insert into public.prazos_lhub(id,empresa_id,status,responsavel) values('new','00000000-0000-0000-0000-000000000010','pendente','Pessoa Um;Pessoa Dois');
update public.prazos_lhub set status='concluido',concluido_por='00000000-0000-0000-0000-000000000001',concluido_nome='Falso' where id='new';
DO $$begin
 if (select concluido_nome from public.prazos_lhub where id='new')<>'Pessoa Dois' then raise exception 'Autoria deve vir da sessão e não do corpo'; end if;
 if (select count(*) from public.audit_log)<>1 then raise exception 'Uma só conclusão'; end if;
end$$;
select set_config('fixture.actor','00000000-0000-0000-0000-000000000001',false);
update public.prazos_lhub set status='concluido',concluido_por=auth.uid(),concluido_nome='Falso' where id='new';
DO $$begin
 if (select concluido_nome from public.prazos_lhub where id='new')<>'Pessoa Dois' then raise exception 'Replay/edição não pode roubar crédito'; end if;
 if (select count(*) from public.audit_log)<>1 then raise exception 'Replay não duplica histórico'; end if;
end$$;
update public.prazos_lhub set status='pendente' where id='new';
DO $$begin
 if exists(select 1 from public.prazos_lhub where id='new' and concluido_por is not null) then raise exception 'Reabertura deve limpar crédito atual'; end if;
end$$;
update public.prazos_lhub set status='concluido' where id='new';
insert into public.tarefas_lhub(id,empresa_id,status,responsavel) values('task','00000000-0000-0000-0000-000000000010','concluida','Pessoa Um;Pessoa Dois');
DO $$begin
 if (select count(*) from public.audit_log)<>4 then raise exception 'Histórico deve preservar primeira baixa, reabertura e nova baixa, mais tarefa'; end if;
 if (select concluido_nome from public.prazos_lhub where id='new')<>'Pessoa Um' then raise exception 'Nova baixa deve ter novo autor'; end if;
 if (select concluido_nome from public.tarefas_lhub where id='task')<>'Pessoa Um' then raise exception 'Tarefa deve registrar autor'; end if;
end$$;
select set_config('fixture.actor','00000000-0000-0000-0000-000000000099',false);
DO $$begin
 begin
   update public.prazos_lhub set status='concluido' where id='old'; -- no new transition
   insert into public.prazos_lhub(id,empresa_id,status) values('forbidden','00000000-0000-0000-0000-000000000010','concluido');
   raise exception 'Não membro não pode concluir';
 exception when raise_exception then
   if sqlerrm<>'Usuário não pertence à empresa' then raise; end if;
 end;
 if exists(select 1 from public.prazos_lhub where id='forbidden') then raise exception 'Gravação parcial'; end if;
end$$;
