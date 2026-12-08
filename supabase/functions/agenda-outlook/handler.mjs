import { PublicError, assertIdentity, seal, unseal, graphCall, sendManual } from './core.mjs';

export function createHandler({env,admin,transport=fetch}) {
const graph = (token,path,method,body) => graphCall(token,path,method,body,transport);

const KEY = env('OUTLOOK_TOKEN_KEY');
const CLIENT = env('OUTLOOK_CLIENT_ID');
const TENANT = env('OUTLOOK_TENANT_ID');
const SCOPE = 'offline_access User.Read Calendars.ReadWrite';
const origins = ['https://legal-hub-seven.vercel.app'];
const allowed = env('OUTLOOK_ALLOWED_EMAILS').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);

function checked(result) { if (result.error) throw new PublicError('Não foi possível guardar ou consultar a conexão. Tente novamente.',503); return result.data; }
const uuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
async function oauth(path, body) {
  const r = await transport(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/${path}`,{
    method:'POST',body:new URLSearchParams({client_id:CLIENT,...body}),signal:AbortSignal.timeout(15000),
  });
  const data = await r.json();
  return {ok:r.ok,data};
}

return async (req) => {
  const origin = req.headers.get('origin') || '';
  const cors = {'Access-Control-Allow-Origin':origins.includes(origin)?origin:origins[0],
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
  const respond = (status,body) => Response.json(body,{status,headers:cors});
  if (origin && !origins.includes(origin)) return respond(403,{error:'Origem não permitida.'});
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
  if (req.method !== 'POST') return respond(405,{error:'Método não permitido.'});
  let lease = null;
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i,'');
    if (!token) throw new PublicError('Entre no Legal Hub para continuar.',401);
    const auth = await admin.auth.getUser(token);
    const user = auth.data.user;
    if (auth.error || !user) throw new PublicError('Sua sessão expirou. Entre novamente no Legal Hub.',401);
    const b = await req.json();
    if (!uuid(b.empresa_id)) throw new PublicError('Empresa inválida.');
    const eid = b.empresa_id;
    const member = checked(await admin.from('usuarios_empresa').select('id').eq('empresa_id',eid).eq('user_id',user.id).maybeSingle());
    if (!member) throw new PublicError('Sem acesso à empresa.',403);
    if (b.action === 'confirm_move') {
      if (!uuid(b.agenda_id) || !uuid(b.pedido)) throw new PublicError('Reagendamento inválido.');
      // Only an RLS-authorized date move can produce a queued key. The private
      // worker derives calendars, original IDs and dates exclusively from the DB.
      const result = await transport(env('SUPABASE_URL')+'/functions/v1/agenda-outlook-pull',{
        method:'POST',headers:{'Content-Type':'application/json','x-legalhub-outlook-key':env('OUTLOOK_PULL_KEY')},
        body:JSON.stringify({mode:'move',empresa_id:eid,agenda_id:b.agenda_id,pedido:b.pedido}),
        signal:AbortSignal.timeout(30000),
      });
      const receipt = await result.json();
      if (!result.ok || receipt.mode!=='move') throw new PublicError('O Outlook ainda não confirmou o reagendamento.',503);
      return respond(200,{confirmed:receipt.updated+receipt.unchanged});
    }
    if (!allowed.includes(String(user.email || '').toLowerCase())) throw new PublicError('A conexão está sendo habilitada primeiro para Lourenço.',403);
    if (!KEY || !CLIENT || !TENANT) throw new PublicError('A conexão com o Outlook ainda está em preparação.',503);
    const aad = `${eid}:${user.id}`;
    const scoped = (table) => admin.from(table).select('*').eq('empresa_id',eid).eq('user_id',user.id);
    const connection = checked(await scoped('agenda_outlook_connections').maybeSingle());
    if (b.action === 'status') {
      let link = null;
      if (b.agenda_id) {
        if (!uuid(b.agenda_id)) throw new PublicError('Compromisso inválido.');
        link = checked(await scoped('agenda_outlook_links').eq('agenda_id',b.agenda_id).maybeSingle());
      }
      return respond(200,{connected:!!connection,email:connection?.email,calendar_name:connection?.calendar_name,
        linked:!!link?.remote_id,attempted:!!link?.attempted,sent_at:link?.sent_at,web_link:link?.web_link,minutes:link?.duration_minutes || 60,
        sync_state:link?.sync_state,sync_checked_at:link?.checked_at,sync_warning:link?.sync_error});
    }
    if (b.action === 'connect') {
      const old = checked(await scoped('agenda_outlook_flows').maybeSingle());
      if (old && new Date(old.expires_at).getTime()>Date.now()) throw new PublicError('Existe uma autorização em andamento. Conclua-a ou aguarde sua expiração.',409);
      const {ok,data} = await oauth('devicecode',{scope:SCOPE});
      const loginUrls = ['https://microsoft.com/devicelogin','https://login.microsoft.com/device'];
      if (!ok || !data.device_code || !loginUrls.includes(data.verification_uri)) throw new PublicError('A Microsoft não iniciou a autorização. Tente novamente.',502);
      const id = crypto.randomUUID();
      const interval = Math.max(5,Number(data.interval)||5);
      checked(await admin.from('agenda_outlook_flows').upsert({id,empresa_id:eid,user_id:user.id,
        device_box:await seal({code:data.device_code,user_code:data.user_code},KEY,aad+':device'),
        expires_at:new Date(Date.now()+data.expires_in*1000).toISOString(),interval_seconds:interval,
        next_poll_at:new Date(Date.now()+interval*1000).toISOString()}, {onConflict:'empresa_id,user_id'}));
      return respond(200,{flow_id:id,user_code:data.user_code,url:data.verification_uri,expires_in:data.expires_in});
    }
    if (b.action === 'pending') {
      const flow = checked(await scoped('agenda_outlook_flows').maybeSingle());
      if (!flow || new Date(flow.expires_at).getTime()<=Date.now()) return respond(200,{pending:false});
      const data = await unseal(flow.device_box,KEY,aad+':device');
      return respond(200,{pending:true,flow_id:flow.id,user_code:data.user_code,url:'https://microsoft.com/devicelogin'});
    }
    if (b.action === 'finish') {
      if (!uuid(b.flow_id)) throw new PublicError('Autorização inválida.');
      const flow = checked(await scoped('agenda_outlook_flows').eq('id',b.flow_id).maybeSingle());
      if (!flow || new Date(flow.expires_at).getTime()<=Date.now()) throw new PublicError('A autorização expirou. Inicie uma nova conexão.');
      const now = new Date().toISOString();
      const claim = checked(await admin.from('agenda_outlook_flows').update({next_poll_at:new Date(Date.now()+flow.interval_seconds*1000).toISOString()})
        .eq('id',flow.id).eq('empresa_id',eid).eq('user_id',user.id).lte('next_poll_at',now).select('id'));
      if (!claim?.length) throw new PublicError('Aguarde alguns segundos antes de conferir novamente.',429);
      const device = await unseal(flow.device_box,KEY,aad+':device');
      const {ok,data} = await oauth('token',{grant_type:'urn:ietf:params:oauth:grant-type:device_code',device_code:device.code});
      if (!ok) {
        if (['authorization_pending','slow_down'].includes(data.error)) return respond(200,{pending:true});
        checked(await admin.from('agenda_outlook_flows').delete().eq('id',flow.id).eq('user_id',user.id).eq('empresa_id',eid));
        throw new PublicError('A Microsoft não concluiu a autorização. Inicie uma nova conexão.');
      }
      checked(await admin.from('agenda_outlook_flows').delete().eq('id',flow.id).eq('user_id',user.id).eq('empresa_id',eid));
      const profile = await graph(data.access_token,'/me?$select=id,mail,userPrincipalName');
      assertIdentity(profile,user,connection);
      const granted = String(data.scope || '').toLowerCase().split(' ');
      if (!granted.includes('calendars.readwrite') || !data.refresh_token) throw new PublicError('A Microsoft não autorizou o acesso necessário à agenda.',403);
      const calendar = await graph(data.access_token,'/me/calendar?$select=id,name,canEdit,owner');
      if (!calendar.id || !calendar.canEdit || String(calendar.owner?.address || '').toLowerCase() !== String(user.email).toLowerCase()) throw new PublicError('O calendário principal não pertence à sua conta ou não pode ser editado.',403);
      checked(await admin.from('agenda_outlook_connections').upsert({empresa_id:eid,user_id:user.id,mailbox_id:profile.id,
        email:user.email,calendar_id:calendar.id,calendar_name:calendar.name,
        token_box:await seal({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+data.expires_in*1000},KEY,aad),updated_at:new Date().toISOString()}));
      checked(await admin.from('agenda_outlook_flows').delete().eq('id',flow.id).eq('user_id',user.id).eq('empresa_id',eid));
      return respond(200,{connected:true,email:user.email,calendar_name:calendar.name});
    }
    if (b.action !== 'send') throw new PublicError('Ação inválida.');
    if (b.confirm !== true || !uuid(b.agenda_id)) throw new PublicError('Confirme explicitamente o envio do compromisso.');
    if (!connection) throw new PublicError('Conecte seu Outlook antes de enviar.',409);
    const event = checked(await admin.from('agenda_eventos').select('*').eq('empresa_id',eid).eq('id',b.agenda_id).maybeSingle());
    if (!event) throw new PublicError('O compromisso não existe mais no Legal Hub.',404);
    if (event.outlook_deleted_at) throw new PublicError('Este compromisso foi excluído no Outlook e retirado da agenda. O histórico foi preservado.',409);
    const claims = checked(await admin.rpc('agenda_outlook_claim',{p_empresa:eid,p_user:user.id,p_agenda:event.id,p_mailbox:connection.mailbox_id,p_calendar:connection.calendar_id}));
    lease = claims?.[0];
    if (!lease) throw new PublicError('Este compromisso já está sendo enviado. Aguarde e confira novamente.',409);
    let tokens = await unseal(connection.token_box,KEY,aad);
    if (tokens.expires_at<Date.now()+60000) {
      const {ok,data} = await oauth('token',{grant_type:'refresh_token',refresh_token:tokens.refresh_token,scope:SCOPE});
      if (!ok) throw new PublicError('Reconecte sua conta do Outlook.',401);
      tokens = {access_token:data.access_token,refresh_token:data.refresh_token || tokens.refresh_token,expires_at:Date.now()+data.expires_in*1000};
      checked(await admin.from('agenda_outlook_connections').update({token_box:await seal(tokens,KEY,aad),updated_at:new Date().toISOString()}).eq('empresa_id',eid).eq('user_id',user.id));
    }
    const call = (path,method,body) => graph(tokens.access_token,path,method,body);
    assertIdentity(await call('/me?$select=id,mail,userPrincipalName'),user,connection);
    const persist = async (patch) => {
      const rows = checked(await admin.from('agenda_outlook_links').update(patch).eq('id',lease.id).eq('empresa_id',eid).eq('user_id',user.id).eq('lease_token',lease.lease_token).select('id'));
      if (!rows?.length) throw new PublicError('O vínculo não pôde ser confirmado. Confira o Outlook antes de tentar novamente.',409);
    };
    const result = await sendManual({event,minutes:Number(b.minutes),link:lease,connection,store:{persist},call});
    return respond(200,result);
  } catch (e) {
    return respond(e instanceof PublicError ? e.status : 503,{error:e instanceof PublicError ? e.message : 'Não foi possível confirmar a operação. Seu evento no Legal Hub foi preservado.'});
  } finally {
    if (lease) await admin.from('agenda_outlook_links').update({lease_token:null,lease_until:null}).eq('id',lease.id).eq('lease_token',lease.lease_token);
  }
};
}
