import test from 'node:test';
import assert from 'node:assert/strict';
import {moveLinkedEvent} from '../supabase/functions/agenda-outlook/move.mjs';
import {graphEvent,hashPayload} from '../supabase/functions/agenda-outlook/core.mjs';
import {remoteProjection} from '../supabase/functions/agenda-outlook/projection.mjs';

async function fixture(hora='23:30:00') {
  const before={id:'local',data:'2026-12-30',hora,titulo:'Teste',tipo:'Reunião',local:'Sala'};
  const event={...before,data:'2027-01-02'}, payload=graphEvent(before,90);
  const remote={...payload,id:'original',isOrganizer:true,attendees:[],type:'singleInstance','@odata.etag':'W/"v1"'};
  const link={remote_id:remote.id,move_dates:[before.data,event.data],duration_minutes:90,
    remote_hash:await hashPayload(remoteProjection(remote)),last_hash:await hashPayload(payload)};
  const calls=[];const f={remote,event,link,calls};
  f.run=()=>moveLinkedEvent({event,link,persist:async p=>Object.assign(link,p),call:async(path,method='GET',body,etag)=>{
    assert.equal(path.split('?')[0],'/me/events/original');
    calls.push(method);
    if(method==='PATCH'){
      assert.deepEqual(Object.keys(body),['start','end']);assert.equal(etag,remote['@odata.etag']);
      if(!f.ignorePatch) Object.assign(remote,body);
      if(f.loseResponse)throw Error('timeout');
    }else assert.equal(method,'GET');
    return structuredClone(remote);
  }});
  return f;
}
test('reagendamento preserva o ID, data de término, duração e campos próprios do Outlook',async()=>{
  for (const hora of ['23:30:00',null]){
    const f=await fixture(hora);f.remote.subject='Editado no Outlook';
    const originalHash=f.link.remote_hash;
    await f.run();
    assert.deepEqual(f.calls,['GET','PATCH','GET']);assert.equal(f.link.move_dates,null);
    assert.equal(f.remote.subject,'Editado no Outlook');assert.equal(f.remote.id,'original');
    assert.equal(f.remote.start.dateTime,'2027-01-02T'+(hora||'00:00:00'));
    assert.equal(f.remote.end.dateTime,'2027-01-03T'+(hora?'01:00:00':'00:00:00'));
    assert.equal(f.link.remote_hash,originalHash);
  }
});
test('resposta de gravação perdida é conferida sem nova gravação',async()=>{
  const f=await fixture();f.loseResponse=true;await assert.rejects(f.run(),/timeout/);
  assert.ok(f.link.move_dates);f.loseResponse=false;await f.run();
  assert.deepEqual(f.calls,['GET','PATCH','GET']);assert.equal(f.link.move_dates,null);
});
test('conflito de data, convidados, recorrência, evento cancelado, ausência de vínculo ou de versão preservam o original',async()=>{
  for(const alterar of [f=>{f.remote.start.dateTime='2026-12-19T23:30:00';f.remote.end.dateTime='2026-12-20T01:00:00'},f=>f.remote.attendees.push({}),f=>f.remote.type='seriesMaster',f=>f.remote.isCancelled=true,f=>f.remote.isOrganizer=false,f=>f.link.remote_id=null,f=>delete f.remote['@odata.etag']]){
    const f=await fixture();alterar(f);await assert.rejects(f.run());assert.ok(f.link.move_dates);assert.ok(f.calls.every(m=>m==='GET'));
  }
});
test('confirmação com data diferente mantém a tentativa pendente',async()=>{
  const f=await fixture();f.ignorePatch=true;await assert.rejects(f.run(),/confirmou/);assert.ok(f.link.move_dates);
});

import {createHandler} from '../supabase/functions/agenda-outlook/handler.mjs';
import {createPullHandler} from '../supabase/functions/agenda-outlook-pull/handler.mjs';
import {seal} from '../supabase/functions/agenda-outlook/core.mjs';

test('pedido autenticado e retomada horária usam cada vínculo persistido e confirmam sem criar eventos',async()=>{
  const office='12311f74-21af-4a72-9b60-6a06399e7f87', agenda=crypto.randomUUID(),pedido=crypto.randomUUID(),actor=crypto.randomUUID();
  const key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const env=k=>({OUTLOOK_TOKEN_KEY:key,OUTLOOK_PULL_KEY:'test-key',OUTLOOK_ALLOWED_EMAILS:'a@example.test,b@example.test',SUPABASE_URL:'https://test.invalid'}[k]||'');
  const state={usuarios_empresa:[{empresa_id:office,user_id:actor}],agenda_eventos:[],agenda_outlook_connections:[],agenda_outlook_links:[]};
  const remotes=new Map(), writes=[];
  for(const name of ['a','b']){
    const f=await fixture();
    if(!state.agenda_eventos.length)state.agenda_eventos.push({...f.event,id:agenda,empresa_id:office});
    const mailbox='mailbox-'+name;
    state.agenda_outlook_links.push({...f.link,id:crypto.randomUUID(),agenda_id:agenda,empresa_id:office,user_id:name,mailbox_id:mailbox,calendar_id:'calendar',move_key:pedido});
    state.agenda_outlook_connections.push({user_id:name,empresa_id:office,email:name+'@example.test',mailbox_id:mailbox,calendar_id:'calendar',
      token_box:await seal({access_token:name,expires_at:Date.now()+600000},key,office+':'+name)});
    remotes.set(name,f.remote);
  }
  const admin={auth:{getUser:async()=>({data:{user:{id:actor,email:'actor@example.test'}}})},
    rpc:async(name,args)=>{
      assert.equal(name,'agenda_outlook_claim');
      const row=state.agenda_outlook_links.find(l=>l.user_id===args.p_user);
      row.lease_token=crypto.randomUUID();return {data:[structuredClone(row)]};
    },
    from(name){
      const filters=[];let patch,singular=false;
      const query={select(){return this},eq(k,v){filters.push(x=>x[k]===v);return this},in(k,v){filters.push(x=>v.includes(x[k]));return this},
        not(k){filters.push(x=>x[k]!=null);return this},order(){return this},limit(){return this},update(obj){patch=obj;return this},
        maybeSingle(){singular=true;return this},then(resolve){
          const rows=state[name].filter(row=>filters.every(f=>f(row)));if(patch)rows.forEach(r=>Object.assign(r,patch));
          return resolve({data:structuredClone(singular?(rows[0]||null):rows)});
        }};
      return query;
    }};
  let unavailable=true;
  const transport=async(url,opts)=>{
    const name=opts.headers.Authorization.slice(7);
    const account=state.agenda_outlook_connections.find(c=>c.user_id===name);
    const path=new URL(url).pathname;
    if(path==='/v1.0/me')return Response.json({id:account.mailbox_id,mail:account.email});
    if(path.includes('/calendars/'))return Response.json({id:'calendar',owner:{address:account.email}});
    assert.equal(path,'/v1.0/me/events/original');
    if(unavailable&&name==='b')return new Response(null,{status:503});
    const remote=remotes.get(name);
    if(opts.method==='PATCH'){assert.equal(opts.headers['If-Match'],'W/"v1"');Object.assign(remote,JSON.parse(opts.body));writes.push(name);}
    else assert.equal(opts.method,'GET');
    return Response.json(remote);
  };
  const pull=createPullHandler({admin,env,transport,now:()=>new Date('2026-12-09T13:00:00Z')});
  const api=createHandler({admin,env,transport:(url,options)=>pull(new Request(url,options))});
  const request=()=>api(new Request('https://test.invalid',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify({action:'confirm_move',empresa_id:office,agenda_id:agenda,pedido})}));
  assert.equal((await request()).status,503);
  assert.deepEqual(writes,['a']);assert.ok(state.agenda_outlook_links[1].move_dates);
  unavailable=false;
  const resume=await pull(new Request('https://test.invalid',{method:'POST',headers:{'x-legalhub-outlook-key':'test-key'},body:'{"mode":"run"}'}));
  assert.equal(resume.status,200);
  assert.deepEqual(writes,['a','b']);
  assert.deepEqual(await (await request()).json(),{confirmed:2});
  assert.deepEqual(writes,['a','b']);assert.equal(remotes.size,2);
});
