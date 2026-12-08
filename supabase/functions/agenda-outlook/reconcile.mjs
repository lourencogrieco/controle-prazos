import {graphEvent,hashPayload} from './core.mjs';
import {remoteProjection} from './projection.mjs';

// Read-only against Microsoft. Store applies a reversible, audited change to the
// existing native record under the same lease used by explicit outbound exports.
export async function reconcileOne({link,event,call,store,clock=()=>Date.now()}) {
  const now=new Date(clock()).toISOString();
  if (!event || !link.remote_id) return {state:'skipped'}; // Never recreate a deleted native event.
  let remote,missing=false;
  try {
    remote=await call('/me/events/'+encodeURIComponent(link.remote_id)+'?$select=id,subject,start,end,isAllDay,location,isCancelled');
    if(remote.id!==link.remote_id) throw Error('Identificador do Outlook não coincide.');
  } catch (error) {
    if(error.graphStatus!==404) throw error; // Auth, permission, throttling and outages are NOT deletions.
    // Confirm a second 404 inside the same scheduled check. The caller has
    // already verified access to the user's own calendar, so a missing item
    // is not inferred from a failed/unauthorized calendar query.
    try {
      remote=await call('/me/events/'+encodeURIComponent(link.remote_id)+'?$select=id,subject,start,end,isAllDay,location,isCancelled');
      if(remote.id!==link.remote_id) throw Error('Identificador do Outlook não coincide.');
    } catch (confirmationError) {
      if(confirmationError.graphStatus!==404) throw confirmationError;
      missing=true;
    }
  }
  const minutes=link.duration_minutes || 60;
  const unchangedLocal=link.last_hash && await hashPayload(graphEvent(event,minutes))===link.last_hash;
  const conflict=async(message)=>{
    await store.persist({checked_at:now,sync_state:'conflict',sync_error:message});
    return {state:'conflict'};
  };
  if(missing) {
    if(event.outlook_deleted_at) {await store.persist({checked_at:now,sync_state:'deleted',sync_error:null});return {state:'unchanged'};}
    if(!unchangedLocal) return conflict('Há alterações locais não enviadas. A exclusão do Outlook precisa de conferência.');
    const applied=await store.apply({before:event,after:null,kind:'deleted',hash:link.last_hash,remoteHash:link.remote_hash,minutes});
    if(!applied) return conflict('O compromisso mudou durante a conferência ou tem outro usuário vinculado. Nenhum dado foi apagado.');
    return {state:'deleted'};
  }
  let projection;
  try {projection=remoteProjection(remote);} catch(error) {return conflict(error.message);}
  const remoteHash=await hashPayload(projection);
  if(event.outlook_deleted_at && projection.cancelled && remoteHash===link.remote_hash) {
    await store.persist({checked_at:now,missing_since:null,sync_state:'deleted',sync_error:null});return {state:'unchanged'};
  }
  if(!event.outlook_deleted_at && remoteHash===link.remote_hash && !projection.cancelled) {
    await store.persist({checked_at:now,missing_since:null,sync_state:'ok',sync_error:null});return {state:'unchanged'};
  }
  if(!unchangedLocal) return conflict('O compromisso mudou nos dois sistemas. As alterações locais foram preservadas para conferência.');
  const kind=projection.cancelled?'deleted':event.outlook_deleted_at?'restored':'updated';
  const after={titulo:projection.titulo,data:projection.data,hora:projection.hora,local:projection.local};
  const nextHash=await hashPayload(graphEvent({...event,...after},projection.minutes));
  const applied=await store.apply({before:event,after,kind,hash:kind==='deleted'?link.last_hash:nextHash,remoteHash,minutes:projection.minutes});
  if(!applied) return conflict('O compromisso mudou durante a conferência. Tente novamente após revisar as alterações.');
  await store.persist({missing_since:null});
  return {state:kind};
}
