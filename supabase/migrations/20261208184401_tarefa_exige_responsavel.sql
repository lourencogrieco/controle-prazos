alter table public.tarefas_lhub
  add constraint tarefa_exige_responsavel
  check (coalesce(responsavel, '') ~ '[^;,[:space:]]');
