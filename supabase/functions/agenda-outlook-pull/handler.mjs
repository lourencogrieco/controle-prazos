import {assertIdentity,seal,unseal,graphCall} from '../agenda-outlook/core.mjs';
import {moveLinkedEvent} from '../agenda-outlook/move.mjs';
import {reconcileOne} from '../agenda-outlook/reconcile.mjs';
const OFFICE='12311f74-21af-4a72-9b60-6a06399e7f87';
async function sameSecret(a,b) {
  if(!a || !b || a.length>256) return false;
  const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
  const [x,y]=await Promise.all([digest(a),digest(b)]);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
export function createPullHandler({env,admin,transport=fetch,now=()=>new Date()}) {
  const checked=r=>{if(r.error)throw Error('storage unavailable');return r.data;};
  return async req=>{
    const reply=(code,data)=>Response.json(data,{status:code,headers:{'Cache-Control':'no-store'}});
    if(req.method!=='POST')return reply(405,{error:'method'});
    if(req.headers.get('origin') || !await sameSecret(req.headers.get('x-legalhub-outlook-key'),env('OUTLOOK_PULL_KEY')))return reply(401,{error:'unauthorized'});
    try {
      const body=await req.json();
      const targeted=body.mode==='move';
      if(targeted && (body.empresa_id!==OFFICE || ![body.agenda_id,body.pedido].every(x=>typeof x==='string' && /^[a-f0-9-]{36}$/i.test(x))))return reply(400,{error:'pedido'});
      if(!['check','run','move'].includes(body.mode))return reply(400,{error:'mode'});
      const check=body.mode==='check';
      const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(now()));
      if(body.mode==='run' && (hour<7 || hour>20))return reply(200,{mode:body.mode,skipped_outside_window:true,errors:0});
      const allowed=env('OUTLOOK_ALLOWED_EMAILS').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
      const connections=checked(await admin.from('agenda_outlook_connections').select('*').eq('empresa_id',OFFICE).in('email',allowed));
      const stats={mode:body.mode,connections:connections.length,calendar_checks:0,checked:0,updated:0,deleted:0,restored:0,pending:0,conflict:0,unchanged:0,skipped:0,errors:0};
      if(!connections.length)return reply(200,stats);
      // A small rotating batch bounds runtime; new/oldest checked links go first.
      let query=admin.from('agenda_outlook_links').select('*').eq('empresa_id',OFFICE)
        .in('user_id',connections.map(c=>c.user_id))
        .not('remote_id','is',null);
      if(targeted)query=query.eq('agenda_id',body.agenda_id).eq('move_key',body.pedido);
      const links=checked(await query.order('checked_at',{ascending:true,nullsFirst:true}).limit(10));
      const access=new Map();
      async function getAccess(c) {
        if(access.has(c.user_id))return access.get(c.user_id);
            const aad=OFFICE+':'+c.user_id;
            let tokens=await unseal(c.token_box,env('OUTLOOK_TOKEN_KEY'),aad);
            if(tokens.expires_at<Date.now()+60000) {
              const r=await transport(`https://login.microsoftonline.com/${env('OUTLOOK_TENANT_ID')}/oauth2/v2.0/token`,{method:'POST',
                body:new URLSearchParams({client_id:env('OUTLOOK_CLIENT_ID'),grant_type:'refresh_token',refresh_token:tokens.refresh_token,scope:'offline_access User.Read Calendars.ReadWrite'}),signal:AbortSignal.timeout(15000)});
              const data=await r.json();if(!r.ok || !data.access_token)throw Error('reconnect');
              tokens={access_token:data.access_token,refresh_token:data.refresh_token||tokens.refresh_token,expires_at:Date.now()+data.expires_in*1000};
              checked(await admin.from('agenda_outlook_connections').update({token_box:await seal(tokens,env('OUTLOOK_TOKEN_KEY'),aad),updated_at:new Date().toISOString()}).eq('empresa_id',OFFICE).eq('user_id',c.user_id));
            }
            const call=(path,method='GET',payload,etag)=>graphCall(tokens.access_token,path,method,payload,transport,etag);
            assertIdentity(await call('/me?$select=id,mail,userPrincipalName'),{email:c.email},c);
            const calendar=await call('/me/calendars/'+encodeURIComponent(c.calendar_id)+'?$select=id,owner');
            if(calendar.id!==c.calendar_id || String(calendar.owner?.address||'').toLowerCase()!==c.email.toLowerCase())throw Error('calendar unavailable');
            access.set(c.user_id,call);
        return access.get(c.user_id);
      }
      if(check) {
        for(const c of connections) {
          try {await getAccess(c);stats.calendar_checks++;}catch(_error){stats.errors++;}
        }
        if(stats.errors)return reply(503,stats);
      }
      for(const original of links) {
        const c=connections.find(x=>x.user_id===original.user_id && x.mailbox_id===original.mailbox_id);
        if(!c){stats.skipped++;continue;}
        if(targeted && !original.move_dates){if(original.sync_state==='ok')stats.unchanged++;continue;}
        let link=original,lease=null;
        const patch=async values=>{
          if(check)return;
          let update=admin.from('agenda_outlook_links').update(values).eq('empresa_id',OFFICE).eq('user_id',link.user_id).eq('id',link.id).eq('lease_token',lease.lease_token);
          update=link.move_key?update.eq('move_key',link.move_key):update.is('move_key',null);
          const rows=checked(await update.select('id'));
          if(!rows?.length)throw Error('lease lost');
        };
        try {
          if(!check) {
            const acquired=checked(await admin.rpc('agenda_outlook_claim',{p_empresa:OFFICE,p_user:link.user_id,p_agenda:link.agenda_id,p_mailbox:c.mailbox_id,p_calendar:c.calendar_id}));
            lease=acquired?.[0];if(!lease){stats.skipped++;continue;}link=lease;
          }
          if(targeted && (link.move_key!==body.pedido || !link.move_dates)){stats.skipped++;continue;}
          if(check && link.move_dates){stats.pending++;continue;}
          const event=checked(await admin.from('agenda_eventos').select('*').eq('empresa_id',OFFICE).eq('id',link.agenda_id).maybeSingle());
          if(!event){await patch({checked_at:new Date().toISOString(),sync_state:'skipped',sync_error:null});stats.skipped++;continue;}
          await getAccess(c);
          const apply=async change=>{
            if(check)return true;
            return checked(await admin.rpc('agenda_outlook_apply',{p_link:link.id,p_lease:lease.lease_token,p_before:change.before,
              p_after:change.after,p_kind:change.kind,p_hash:change.hash,p_remote_hash:change.remoteHash,p_minutes:change.minutes}));
          };
          const call=access.get(c.user_id);
          const result=link.move_dates
            ? await moveLinkedEvent({link,event,call,persist:patch})
            : await reconcileOne({link,event,call:path=>call(path),store:{persist:patch,apply}});
          stats.checked++;if(result.state in stats)stats[result.state]++;
        }catch(_error){
          stats.errors++;
          try {await patch({checked_at:new Date().toISOString(),sync_state:'error',sync_error:link.move_dates && _error.status===409 ? _error.message : 'Não foi possível conferir o Outlook. O compromisso foi preservado; confira a conexão.'});}catch(_ignored){/* no false success */}
        }finally{
          if(lease)await admin.from('agenda_outlook_links').update({lease_token:null,lease_until:null}).eq('id',lease.id).eq('empresa_id',OFFICE).eq('lease_token',lease.lease_token);
        }
      }
      return reply(stats.errors?503:200,stats);
    }catch(_error){return reply(503,{error:'Não foi possível concluir a conferência. Nenhuma exclusão foi presumida.'});}
  };
}
