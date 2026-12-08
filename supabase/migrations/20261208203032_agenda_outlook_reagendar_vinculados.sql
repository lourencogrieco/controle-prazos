-- Only the explicit drag RPC queues a remote move, in the same transaction as
-- the RLS-checked agenda update. Ordinary edits, imports and the hourly pull do not.
alter table public.agenda_outlook_links
  add column move_key uuid,
  add column move_dates date[];

create schema if not exists private;
create function private.agenda_enqueue_outlook_move() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pedido uuid := nullif(current_setting('legalhub.outlook_move', true), '')::uuid;
  quantidade integer;
begin
  if pedido is null then return new; end if;
  update public.agenda_outlook_links
    set move_key = pedido,
        move_dates = coalesce(move_dates, array[old.data]) || array[new.data],
        checked_at = null, sync_state = 'pending', sync_error = null
    where empresa_id = new.empresa_id and agenda_id = new.id
      and remote_id is not null and sync_state <> 'deleted';
  get diagnostics quantidade = row_count;
  perform set_config('legalhub.outlook_move_count', quantidade::text, true);
  return new;
end $$;
revoke all on function private.agenda_enqueue_outlook_move() from public, anon, authenticated;
create trigger agenda_enqueue_outlook_move after update of data on public.agenda_eventos
  for each row when (old.data is distinct from new.data)
  execute function private.agenda_enqueue_outlook_move();

create function public.agenda_reagendar(p_empresa uuid,p_agenda uuid,p_origem date,p_destino date)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  resultado public.agenda_eventos;
  pedido uuid := gen_random_uuid();
begin
  if p_origem is null or p_destino is null or p_origem = p_destino then
    raise exception 'Escolha um dia diferente.';
  end if;
  perform set_config('legalhub.outlook_move', pedido::text, true);
  perform set_config('legalhub.outlook_move_count','0', true);
  update public.agenda_eventos set data = p_destino
    where empresa_id=p_empresa and id=p_agenda and data=p_origem and outlook_deleted_at is null
    returning * into resultado;
  perform set_config('legalhub.outlook_move','',true);
  return jsonb_build_object('evento',case when resultado.id is not null then to_jsonb(resultado) end,
    'pedido',pedido,'vinculos',current_setting('legalhub.outlook_move_count')::integer);
end $$;
revoke all on function public.agenda_reagendar(uuid,uuid,date,date) from public, anon;
grant execute on function public.agenda_reagendar(uuid,uuid,date,date) to authenticated;
