-- Run only in an isolated PostgreSQL database.
create role legalhub_internal_job;
create function public.provisionar_usuario_empresa_auth(uuid,text,jsonb) returns integer language sql security definer as $$select 1$$;
grant execute on function public.provisionar_usuario_empresa_auth(uuid,text,jsonb) to anon,authenticated,legalhub_internal_job;
create function public.limpar_intimacoes_arquivadas(integer) returns integer language sql security definer as $$select 1$$;
grant execute on function public.limpar_intimacoes_arquivadas(integer) to anon,authenticated,legalhub_internal_job;
create function public.convidar_usuario_empresa(uuid,text,text,text,text) returns integer language sql security definer as $$select 1$$;
grant execute on function public.convidar_usuario_empresa(uuid,text,text,text,text) to anon,authenticated,legalhub_internal_job;
create function public.criar_empresa_e_usuario(text,text) returns integer language sql security definer as $$select 1$$;
grant execute on function public.criar_empresa_e_usuario(text,text) to anon,authenticated,legalhub_internal_job;
create function public.update_user_perfil(uuid,text) returns integer language sql security definer as $$select 1$$;
grant execute on function public.update_user_perfil(uuid,text) to anon,authenticated,legalhub_internal_job;
create function public.salvar_prazo_lhub(text,text,text,text,text,date,text,text,text,text,date,integer,text,boolean,jsonb) returns integer language sql security definer as $$select 1$$;
grant execute on function public.salvar_prazo_lhub(text,text,text,text,text,date,text,text,text,text,date,integer,text,boolean,jsonb) to anon,authenticated,legalhub_internal_job;
create function public.atualizar_status_intimacao(text,text) returns integer language sql security definer as $$select 1$$;
grant execute on function public.atualizar_status_intimacao(text,text) to anon,authenticated,legalhub_internal_job;
create function public.importar_intimacoes_pje(jsonb) returns integer language sql security definer as $$select 1$$;
grant execute on function public.importar_intimacoes_pje(jsonb) to anon,authenticated,legalhub_internal_job;
create function public.vincular_intimacao_pasta(text,text,text) returns integer language sql security definer as $$select 1$$;
grant execute on function public.vincular_intimacao_pasta(text,text,text) to anon,authenticated,legalhub_internal_job;
\ir ../supabase/migrations/20261208150000_restringir_funcoes_internas.sql
DO $$begin
 if has_function_privilege('anon','public.limpar_intimacoes_arquivadas(integer)','EXECUTE') then raise exception 'Anônimo não pode executar limpeza'; end if;
 if not has_function_privilege('authenticated','public.limpar_intimacoes_arquivadas(integer)','EXECUTE') then raise exception 'Cliente autenticado preservado'; end if;
 if has_function_privilege('authenticated','public.provisionar_usuario_empresa_auth(uuid,text,jsonb)','EXECUTE') then raise exception 'Provisionamento deve ser interno'; end if;
 if not has_function_privilege('legalhub_internal_job','public.provisionar_usuario_empresa_auth(uuid,text,jsonb)','EXECUTE') then raise exception 'Privilégio interno preservado'; end if;
end$$;
