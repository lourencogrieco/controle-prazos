// Only fields represented by the native agenda can be imported. No attendee,
// participant, responsible-user or unrelated mailbox data is imported.
export function remoteProjection(remote) {
  const zone = t => ['E. South America Standard Time','America/Sao_Paulo'].includes(t?.timeZone);
  if (!zone(remote.start) || !zone(remote.end)) throw Error('Fuso do compromisso não confirmado.');
  const start=String(remote.start.dateTime || '').slice(0,19),end=String(remote.end.dateTime || '').slice(0,19);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(end)) throw Error('Data do compromisso não confirmada.');
  const duration=(new Date(end+'Z').getTime()-new Date(start+'Z').getTime())/60000;
  if (remote.isAllDay ? duration!==1440 : ![15,30,45,60,90,120].includes(duration)) throw Error('Duração alterada no Outlook precisa de conferência.');
  const titulo=String(remote.subject || '').trim();
  if (!titulo) throw Error('Título alterado no Outlook precisa de conferência.');
  return {titulo,data:start.slice(0,10),hora:remote.isAllDay?null:start.slice(11,19),local:remote.location?.displayName || null,
    minutes:remote.isAllDay?60:duration,cancelled:remote.isCancelled===true};
}
