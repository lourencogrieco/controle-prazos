// Calendar exports and linked date moves share this transport and identity checks.
import { remoteProjection } from './projection.mjs';
export const PROPERTY = 'String {f0676d5e-8eb6-4f2b-b49b-b8a7375e6040} Name LegalHubExport';
export class PublicError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function assertIdentity(profile, user, previous) {
  const email = String(user.email || '').trim().toLowerCase();
  const addresses = [profile.mail, profile.userPrincipalName].map(s => String(s || '').trim().toLowerCase());
  if (!profile.id || !email || !addresses.includes(email) || (previous && previous.mailbox_id !== profile.id)) {
    throw new PublicError('Conecte a mesma conta de e-mail usada para entrar no Legal Hub.', 403);
  }
}
export async function seal(value, secret, aad) {
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(secret), c => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(aad)}, key, new TextEncoder().encode(JSON.stringify(value))));
  return btoa(String.fromCharCode(...iv, ...cipher));
}
export async function unseal(box, secret, aad) {
  const bytes = Uint8Array.from(atob(box), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(secret), c => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(aad)},key,bytes.slice(12))));
}
export function graphEvent(event, minutes) {
  if (![15,30,45,60,90,120].includes(minutes)) throw new PublicError('Escolha uma duração válida.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.data) || !event.titulo?.trim()) throw new PublicError('O compromisso precisa de título e data.');
  const time = event.hora ? String(event.hora).slice(0,8) : '00:00:00';
  if (!/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) throw new PublicError('Horário inválido.');
  const start = `${event.data}T${time.length === 5 ? time + ':00' : time}`;
  const stamp = new Date(start + 'Z'); // Wall-clock arithmetic only; Graph receives explicit São Paulo timezone.
  if (!Number.isFinite(stamp.getTime()) || stamp.toISOString().slice(0,10) !== event.data) throw new PublicError('Data inválida.');
  const end = new Date(stamp.getTime() + (event.hora ? minutes * 60000 : 86400000)).toISOString().slice(0,19);
  return {
    subject:event.titulo.trim(),
    body:{contentType:'text',content:['Compromisso enviado manualmente pelo Legal Hub.', event.tipo || '', event.local || ''].filter(Boolean).join('\n')},
    start:{dateTime:start,timeZone:'E. South America Standard Time'},
    end:{dateTime:end,timeZone:'E. South America Standard Time'},
    isAllDay:!event.hora,
    location:{displayName:event.local || ''},
    // No attendees: adding office participant names must never send invitations.
  };
}
export async function hashPayload(payload) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload))))].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export async function graphCall(token, path, method = 'GET', body, transport = fetch, etag) {
  if (!/^\/me(?:\/|\?)/.test(path)) throw new Error('Graph path rejected');
  const r = await transport('https://graph.microsoft.com/v1.0' + path, {
    method, headers:{...(etag ? {'If-Match':etag} : {}), Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'IdType="ImmutableId", outlook.timezone="E. South America Standard Time"'},
    ...(body ? {body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    if (r.status === 401) throw new PublicError('Reconecte sua conta do Outlook.',401);
    if (r.status === 404) {
      const error = new PublicError('O compromisso ou calendário não foi encontrado no Outlook. Nenhuma nova cópia foi criada.',409);
      error.graphStatus=404;
      throw error;
    }
    throw new PublicError('O Outlook não confirmou a operação. Tente novamente para conferir o resultado.',502);
  }
  return r.status === 204 ? {} : r.json();
}

// store.persist writes under the lease. attempted is durably stored BEFORE POST.
// A lost POST response is reconciled by exact private marker, never by title/date.
// If no receipt can be recovered, fail closed: do not issue a second POST.
export async function sendManual({event,minutes,link,connection,store,call}) {
  if (link.mailbox_id !== connection.mailbox_id) throw new PublicError('Este compromisso está vinculado a outra conta. Reconecte a conta original.',409);
  const payload = graphEvent(event,minutes);
  const hash = await hashPayload(payload);
  let remoteId = link.remote_id;
  let webLink = link.web_link;
  let justCreated = false;
  if (!remoteId && link.attempted) {
    const filter = `singleValueExtendedProperties/Any(ep: ep/id eq '${PROPERTY}' and ep/value eq '${link.id}')`;
    const found = await call('/me/events?$filter='+encodeURIComponent(filter)+'&$select=id,webLink&$top=2');
    if (found.value?.length !== 1) throw new PublicError('O envio anterior ainda não pôde ser confirmado. Não criei outra cópia; confira o Outlook antes de prosseguir.',409);
    remoteId = found.value[0].id; webLink = found.value[0].webLink;
    await store.persist({remote_id:remoteId,web_link:webLink});
  }
  if (!remoteId) {
    await store.persist({attempted:true});
    const made = await call('/me/calendars/'+encodeURIComponent(link.calendar_id)+'/events','POST',{
      ...payload,transactionId:link.id,singleValueExtendedProperties:[{id:PROPERTY,value:link.id}],
    });
    if (!made.id) throw new PublicError('O Outlook não confirmou o identificador do compromisso. Não repita como novo evento.',502);
    remoteId = made.id; webLink = made.webLink; justCreated = true;
    await store.persist({remote_id:remoteId,web_link:webLink || null});
  }
  // Always read back: never claim success from only a local receipt.
  if (!justCreated) {
    const current = await call('/me/events/'+encodeURIComponent(remoteId)+'?$select=id,isOrganizer,attendees,webLink');
    if (current.isOrganizer === false || current.attendees?.length) throw new PublicError('Este compromisso tem convidados ou outro organizador. Atualize-o diretamente no Outlook para evitar convites involuntários.',409);
    await call('/me/events/'+encodeURIComponent(remoteId),'PATCH',payload);
    webLink = current.webLink || webLink;
  }
  const confirmed = await call('/me/events/'+encodeURIComponent(remoteId)+'?$select=id,subject,start,end,isAllDay,webLink,location,isCancelled');
  const sameWall = (a,b) => String(a || '').slice(0,19) === String(b || '').slice(0,19);
  if (confirmed.id !== remoteId || confirmed.subject !== payload.subject || confirmed.isAllDay !== payload.isAllDay ||
      !sameWall(confirmed.start?.dateTime,payload.start.dateTime) || !sameWall(confirmed.end?.dateTime,payload.end.dateTime)) {
    throw new PublicError('O Outlook recebeu a operação, mas os dados ainda não coincidem. Atualize novamente; o vínculo foi preservado.',409);
  }
  const sentAt = new Date().toISOString();
  await store.persist({last_hash:hash,remote_hash:await hashPayload(remoteProjection(confirmed)),missing_since:null,
    sync_state:'ok',sync_error:null,duration_minutes:minutes,sent_at:sentAt,web_link:confirmed.webLink || webLink || null});
  return {ok:true,remote_id:remoteId,sent_at:sentAt,web_link:confirmed.webLink || webLink || null,created:justCreated};
}
