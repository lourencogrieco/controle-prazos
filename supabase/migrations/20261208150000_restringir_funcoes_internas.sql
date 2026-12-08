-- Close anonymous execution of Legal Hub mutations. Authenticated clients keep
-- the current permissions; token-protected collection jobs are not changed.
revoke execute on function public.provisionar_usuario_empresa_auth(uuid,text,jsonb) from public, anon, authenticated;
revoke execute on function public.limpar_intimacoes_arquivadas(integer) from public, anon;
revoke execute on function public.convidar_usuario_empresa(uuid,text,text,text,text) from public, anon;
revoke execute on function public.criar_empresa_e_usuario(text,text) from public, anon;
revoke execute on function public.update_user_perfil(uuid,text) from public, anon;
revoke execute on function public.salvar_prazo_lhub(text,text,text,text,text,date,text,text,text,text,date,integer,text,boolean,jsonb) from public, anon;
revoke execute on function public.atualizar_status_intimacao(text,text) from public, anon;
revoke execute on function public.importar_intimacoes_pje(jsonb) from public, anon;
revoke execute on function public.vincular_intimacao_pasta(text,text,text) from public, anon;
