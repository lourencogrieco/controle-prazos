-- Relações cadastrais da pasta; não são atos judiciais nem abrem prazos.
alter table public.pastas
  add column processos_vinculados jsonb not null default '[]'::jsonb
    check (jsonb_typeof(processos_vinculados) = 'array');
