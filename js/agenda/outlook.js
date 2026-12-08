// Manual export only. Opening/saving the native agenda never creates an Outlook event.
let outlookModalVersion = 0;
let outlookFlow = null;

async function outlookAgendaRequest(action, extra = {}) {
  const company = state.empresaId;
  const user = state.user?.id;
  if (!company || !user) throw new Error('Entre novamente no Legal Hub.');
  const {data,error} = await db.functions.invoke('agenda-outlook',{body:{action,empresa_id:company,...extra}});
  if (state.empresaId !== company || state.user?.id !== user) throw new Error('A sessão mudou. Reabra o compromisso.');
  if (error) {
    let message = 'Não foi possível confirmar a conexão com o Outlook.';
    try { const body = await error.context.json(); message = body.error || message; } catch (_) { /* no server details exposed */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function outlookStatusText(text) {
  document.getElementById('evOutlookStatus').textContent = text;
}

async function prepararOutlookEvento(id) {
  const version = ++outlookModalVersion;
  outlookFlow = null;
  const check = document.getElementById('evOutlookSend');
  check.checked = false; check.disabled = true;
  document.getElementById('evOutlookMinutes').value = '60';
  document.getElementById('evOutlookSendLabel').textContent = 'Enviar ao meu Outlook ao salvar';
  document.getElementById('evOutlookAuth').hidden = true;
  document.getElementById('evOutlookManage').hidden = true;
  document.getElementById('evOutlookConnect').hidden = false;
  outlookStatusText('Conferindo conexão…');
  try {
    const status = await outlookAgendaRequest('status',id ? {agenda_id:id} : {});
    if (version !== outlookModalVersion) return;
    check.disabled = !status.connected;
    document.getElementById('evOutlookManage').hidden = false;
    document.getElementById('evOutlookManage').open = !status.connected;
    document.getElementById('evOutlookConnect').textContent = status.connected ? 'Reconectar meu Outlook' : 'Conectar meu Outlook';
    document.getElementById('evOutlookMinutes').value = String(status.minutes || 60);
    document.getElementById('evOutlookSendLabel').textContent = status.linked || status.attempted ? 'Atualizar / conferir no meu Outlook ao salvar' : 'Enviar ao meu Outlook ao salvar';
    const receipt = status.sent_at ? ' Último envio confirmado em '+new Date(status.sent_at).toLocaleString('pt-BR')+'.' : '';
    outlookStatusText(status.connected ? 'Outlook conectado: '+status.email+' · '+status.calendar_name+'.'+receipt+(status.sync_warning ? ' '+status.sync_warning : '') : 'Seu Outlook ainda não está conectado. Você pode salvar somente no Legal Hub.');
  } catch (error) {
    if (version === outlookModalVersion) {
      document.getElementById('evOutlookManage').hidden = false;
      document.getElementById('evOutlookManage').open = false;
      outlookStatusText(error.message+' Você pode salvar somente no Legal Hub.');
    }
  }
}

function mostrarAutorizacaoOutlook(flow) {
  outlookFlow = flow.flow_id;
  document.getElementById('evOutlookCode').textContent = flow.user_code;
  document.getElementById('evOutlookAuth').hidden = false;
  outlookStatusText(document.getElementById('evOutlookSend').disabled
    ? 'Conclua o login na aba da Microsoft usando o código abaixo. Nenhum compromisso será criado durante a conexão.'
    : 'Sua conta continua vinculada. Para refazer a conexão, conclua o login na aba da Microsoft usando o código abaixo.');
}

document.getElementById('evOutlookConnect').addEventListener('click', async () => {
  const version = outlookModalVersion;
  const btn = document.getElementById('evOutlookConnect'); btn.disabled = true;
  try {
    // Open directly inside the click gesture, before network awaits, so browsers
    // allow the login tab. Keep the original form and its values untouched.
    window.open('https://microsoft.com/devicelogin', '_blank', 'noopener,noreferrer');
    const pending = await outlookAgendaRequest('pending');
    const flow = pending.pending ? pending : await outlookAgendaRequest('connect');
    if (version === outlookModalVersion) mostrarAutorizacaoOutlook(flow);
  } catch (error) { if (version === outlookModalVersion) outlookStatusText(error.message); }
  finally { btn.disabled = false; }
});

document.getElementById('evOutlookFinish').addEventListener('click', async () => {
  if (!outlookFlow) return;
  const version = outlookModalVersion;
  const btn = document.getElementById('evOutlookFinish'); btn.disabled = true;
  try {
    const result = await outlookAgendaRequest('finish',{flow_id:outlookFlow});
    if (version !== outlookModalVersion) return;
    if (result.pending) { outlookStatusText('A Microsoft ainda aguarda sua autorização. Conclua o login e confira novamente.'); return; }
    await prepararOutlookEvento(document.getElementById('evId')?.value || '');
  } catch (error) { if (version === outlookModalVersion) outlookStatusText(error.message); }
  finally { btn.disabled = false; }
});

async function enviarEventoOutlook(id) {
  const result = await outlookAgendaRequest('send',{
    agenda_id:id,confirm:true,minutes:Number(document.getElementById('evOutlookMinutes').value),
  });
  if (!result?.ok || !result.sent_at || !result.remote_id) throw new Error('O Outlook ainda não confirmou o compromisso.');
  return result;
}
