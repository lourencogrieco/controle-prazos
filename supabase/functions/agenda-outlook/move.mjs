import {graphEvent, hashPayload, PublicError} from './core.mjs';
import {remoteProjection} from './projection.mjs';

// A pending move references an existing immutable remote ID. Never search/create
// a replacement. Move the remote clock times, preserving independently edited text.
export async function moveLinkedEvent({link,event,call,persist}) {
  const dates = link.move_dates;
  const target = dates?.at(-1);
  if (!target || !link.remote_id || !event || event.outlook_deleted_at || event.data !== target)
    throw new PublicError('O compromisso mudou. Confira a data no Legal Hub.',409);
  const path = '/me/events/' + encodeURIComponent(link.remote_id);
  const fields = '?$select=id,subject,start,end,isAllDay,location,isCancelled,isOrganizer,attendees,type';
  const read = async () => {
    const item = await call(path + fields);
    if (item.id !== link.remote_id || item.isCancelled || item.type !== 'singleInstance' ||
        item.isOrganizer !== true || !Array.isArray(item.attendees) || item.attendees.length)
      throw new PublicError('Confira no Outlook o compromisso cancelado, recorrente, com convidados ou de outro organizador.',409);
    return {item, projection:remoteProjection(item)};
  };
  let {item,projection} = await read();
  if (!dates.includes(projection.data))
    throw new PublicError('A data também foi alterada no Outlook. Confira as duas agendas.',409);
  if (projection.data !== target) {
    const times = graphEvent({data:target,hora:projection.hora,titulo:projection.titulo},projection.minutes);
    if (!item['@odata.etag']) throw new PublicError('O Outlook não confirmou a versão atual do evento.',409);
    await call(path,'PATCH',{start:times.start,end:times.end},item['@odata.etag']);
    const confirmed = await read();
    if (confirmed.projection.data !== target || confirmed.projection.hora !== projection.hora ||
        confirmed.projection.minutes !== projection.minutes)
      throw new PublicError('O Outlook ainda não confirmou a nova data e o horário.',409);
    projection = confirmed.projection;
  }
  // Keep local-only edits pending. Advance the baseline only when we can
  // identify the exact previously acknowledged native payload.
  let lastHash = link.last_hash;
  for (const data of new Set(dates)) {
    if (await hashPayload(graphEvent({...event,data},link.duration_minutes)) === link.last_hash) {
      lastHash = await hashPayload(graphEvent(event,link.duration_minutes));
      break;
    }
  }
  const now = new Date().toISOString();
  // Preserve the old remote baseline for independently edited fields so the
  // usual pull can still deliver them to the native agenda.
  let remoteHash = link.remote_hash;
  for (const data of new Set(dates)) {
    if (await hashPayload({...projection,data}) === link.remote_hash) {
      remoteHash = await hashPayload(projection);
      break;
    }
  }
  await persist({move_dates:null,last_hash:lastHash,remote_hash:remoteHash,sync_state:'ok',sync_error:null,
    sent_at:now,checked_at:now,missing_since:null});
  return {state:'updated'};
}
