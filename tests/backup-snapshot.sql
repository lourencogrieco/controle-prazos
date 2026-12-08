-- Isolated PostgreSQL fixtures only.
create schema auth; create schema storage; create schema supabase_migrations;
create function auth.role() returns text language sql stable as $$select current_setting('fixture.role',true)$$;
DO $$begin if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end$$;
create table public.empresas(id text,nome text);
create table public.usuarios_empresa(empresa_id text,user_id text);
create table public.prazos_lhub(id text,empresa_id text,status text);
create table auth.users(id text,email text);
create table auth.identities(user_id text,provider text);
create table storage.objects(bucket_id text,name text);
create table supabase_migrations.schema_migrations(version text);
insert into public.empresas values('12311f74-21af-4a72-9b60-6a06399e7f87','Exemplo'),('outro','Outro');
insert into public.usuarios_empresa values('12311f74-21af-4a72-9b60-6a06399e7f87','user-one'),('outro','user-two');
insert into public.prazos_lhub values('one','12311f74-21af-4a72-9b60-6a06399e7f87','pendente'),('two','outro','pendente');
insert into auth.users values('user-one','one@fixture.test'),('user-two','two@fixture.test');
insert into auth.identities values('user-one','fixture'),('user-two','fixture');
insert into storage.objects values('documentos','12311f74-21af-4a72-9b60-6a06399e7f87/x.pdf'),('documentos','outro/x.pdf');
\ir ../supabase/migrations/20261208160000_backup_snapshot_somente_leitura.sql
DO $$begin
 if has_function_privilege('anon','public.legalhub_backup_snapshot()','EXECUTE') or has_function_privilege('authenticated','public.legalhub_backup_snapshot()','EXECUTE') then raise exception 'Snapshot não é RPC de usuário'; end if;
 begin perform public.legalhub_backup_snapshot(); raise exception 'Faltou autenticação'; exception when raise_exception then if sqlerrm<>'Acesso restrito ao backup' then raise; end if; end;
end$$;
select set_config('fixture.role','service_role',false);
DO $$declare s jsonb;begin
 s:=public.legalhub_backup_snapshot();
 if jsonb_array_length(s->'tables'->'prazos_lhub')<>1 or jsonb_array_length(s->'auth_users')<>1 or jsonb_array_length(s->'auth_identities')<>1 or jsonb_array_length(s->'storage_objects')<>1 then raise exception 'Escopo misturou empresas'; end if;
 if (select count(*) from public.prazos_lhub)<>2 then raise exception 'Backup não pode alterar registros'; end if;
end$$;
create table public.futura_sem_escopo(id text);
DO $$begin
 begin perform public.legalhub_backup_snapshot(); raise exception 'Nova tabela sem escopo não pode ser ignorada'; exception when raise_exception then if sqlerrm not like 'Tabela sem escopo%' then raise; end if; end;
end$$;
drop table public.futura_sem_escopo;
\ir ../supabase/migrations/20261208163000_backup_preservar_precisao.sql
alter table public.prazos_lhub add column valor numeric;
update public.prazos_lhub set valor=9007199254740993.123456789 where id='one';
DO $$declare s text;begin
 s:=public.legalhub_backup_snapshot_text();
 if s not like '%9007199254740993.123456789%' then raise exception 'Precisão numérica perdida'; end if;
end$$;
