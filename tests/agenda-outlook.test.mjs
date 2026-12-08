import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {assertIdentity,seal,unseal,graphEvent,graphCall,sendManual} from '../supabase/functions/agenda-outlook/core.mjs';

const event = {data:'2026-12-31',hora:'23:30:00',titulo:'Reunião de teste isolado',tipo:'Reunião',local:'Sala virtual',participantes:'Pessoa A;Pessoa B'};
function fixture() {
  const link = {id:'receipt-1',mailbox_id:'own',calendar_id:'calendar-1',attempted:false};
  const calls=[]; let remote=null; let lost=false;
  const store = {persist:async patch=>Object.assign(link,patch)};
  const call = async (path,method='GET',body) => {
    calls.push({path,method,body});
    if (method==='POST') {
      remote={...body,id:'remote-1',webLink:'https://outlook.office.com/calendar/item/test',isOrganizer:true};
      if(lost) throw Error('lost response');
      return remote;
    }
    if (path.includes('$filter=')) return {value:remote?[remote]:[]};
    if (!remote) throw Error('not found');
    if (method==='PATCH') Object.assign(remote,body);
    return structuredClone(remote);
  };
  const run = (changed=event)=>sendManual({event:changed,minutes:60,link,connection:{mailbox_id:'own'},store,call});
  return {link,calls,run,setLost:v=>lost=v,getRemote:()=>remote};
}
test('explicit export creates once; manual re-send updates the same ID without attendees',async()=>{
  const f=fixture(); const first=await f.run(); const second=await f.run({...event,titulo:'Atualizada'});
  assert.equal(first.remote_id,second.remote_id);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);
  assert.equal(f.getRemote().subject,'Atualizada');
  assert.ok(f.calls.filter(c=>c.body).every(c=>!('attendees' in c.body)));
  assert.equal(f.calls.find(c=>c.method==='POST').body.transactionId,f.link.id);
});
test('lost create receipt is recovered by exact marker, never a new POST',async()=>{
  const f=fixture();f.setLost(true);await assert.rejects(f.run(),/lost/);
  assert.equal(f.link.attempted,true);assert.equal(f.link.remote_id,undefined);
  await f.run();assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  assert.equal(f.link.remote_id,'remote-1');
});
test('uncertain request with no recovered event fails closed without creating',async()=>{
  const f=fixture();f.link.attempted=true;
  await assert.rejects(f.run(),/Não criei outra cópia/);
  assert.equal(f.calls.filter(c=>c.method!=='GET').length,0);
});
test('persist failure before attempted marker prevents any Outlook write',async()=>{
  let calls=0;
  await assert.rejects(sendManual({event,minutes:60,link:{id:'x',mailbox_id:'own'},connection:{mailbox_id:'own'},store:{persist:async()=>{throw Error('storage');}},call:async()=>{calls++;}}),/storage/);
  assert.equal(calls,0);
});
test('mailbox mismatch, attendee meeting and missing remote never create replacement',async()=>{
  const f=fixture(); f.link.mailbox_id='another';await assert.rejects(f.run(),/outra conta/);assert.equal(f.calls.length,0);
  f.link.mailbox_id='own';await f.run();f.getRemote().attendees=[{emailAddress:{address:'person@example.test'}}];
  await assert.rejects(f.run(),/convidados/);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  const g=fixture();g.link.remote_id='missing';await assert.rejects(g.run(),/not found/);assert.equal(g.calls.filter(c=>c.method!=='GET').length,0);
});
test('only read-back of matching remote dates/title can confirm success',async()=>{
  const f=fixture();await f.run();
  f.getRemote().start={dateTime:'2026-01-01T01:00:00'};
  // Simulate Graph accepting PATCH but failing to apply it.
  await assert.rejects(sendManual({event,minutes:60,link:f.link,connection:{mailbox_id:'own'},store:{persist:async()=>{}},call:async(p,m)=>m==='PATCH'?{}:f.getRemote()}),/não coincidem/);
});
test('São Paulo wall clock, midnight rollover and all-day preserve correct dates',()=>{
  const p=graphEvent(event,60);assert.equal(p.end.dateTime,'2027-01-01T00:30:00');
  assert.equal(p.start.timeZone,'E. South America Standard Time');
  const day=graphEvent({...event,hora:null},30);assert.equal(day.isAllDay,true);assert.equal(day.end.dateTime,'2027-01-01T00:00:00');
  assert.throws(()=>graphEvent(event,1000));assert.throws(()=>graphEvent({...event,data:'2026-02-30'},60));
});
test('account verification refuses a different mailbox or login',()=>{
  assertIdentity({id:'own',mail:'me@example.test'},{email:'me@example.test'});
  assert.throws(()=>assertIdentity({id:'other',mail:'you@example.test'},{email:'me@example.test'}));
  assert.throws(()=>assertIdentity({id:'other',mail:'me@example.test'},{email:'me@example.test'},{mailbox_id:'own'}));
});
test('tokens encrypted with company/user binding and tamper detection',async()=>{
  const key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const box=await seal({token:'synthetic'},key,'company:user');
  assert.ok(!box.includes('synthetic'));assert.deepEqual(await unseal(box,key,'company:user'),{token:'synthetic'});
  await assert.rejects(unseal(box,key,'other:user'));
  await assert.rejects(unseal(box.slice(0,-4)+'AAAA',key,'company:user'));
});
test('Graph calls use immutable IDs/timezone, safe path and no real transport',async()=>{
  let called=false;
  await graphCall('synthetic','/me/calendar','GET',undefined,async(url,opts)=>{
    called=true;assert.match(opts.headers.Prefer,/ImmutableId/);assert.match(opts.headers.Prefer,/E\. South America/);
    return Response.json({id:'fake'});
  });assert.ok(called);
  await assert.rejects(graphCall('synthetic','/users/other/events','GET',undefined,()=>{throw Error('must not call');}));
});
test('manual UI starts unchecked; opening modal only reads status and resets old selection',async()=>{
  const elements=new Map();const node=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',hidden:false,disabled:false,checked:false,addEventListener(){}});return elements.get(id);};
  let actions=[];
  const ctx=vm.createContext({state:{empresaId:'company',user:{id:'user'}},document:{getElementById:node},db:{functions:{invoke:async(_n,req)=>{actions.push(req.body.action);return {data:{connected:true,email:'me@example.test',calendar_name:'Agenda',linked:true,minutes:30}};}}},Date,Error,Number,String});
  vm.runInContext(fs.readFileSync('js/agenda/outlook.js','utf8'),ctx);
  await vm.runInContext("prepararOutlookEvento('id')",ctx);
  assert.deepEqual(actions,['status']);assert.equal(node('evOutlookSend').checked,false);assert.equal(node('evOutlookMinutes').value,'30');
  assert.equal(node('evOutlookManage').hidden,false);assert.equal(node('evOutlookManage').open,false);
  node('evOutlookSend').checked=true;await vm.runInContext("prepararOutlookEvento('id')",ctx);assert.equal(node('evOutlookSend').checked,false);
});
test('frontend order/default, explicit outbound send and no agenda-triggered Graph writes',()=>{
  const html=fs.readFileSync('index.html','utf8'),agenda=fs.readFileSync('js/agenda.js','utf8');
  assert.ok(html.indexOf('data-filtro="minha"')<html.indexOf('data-filtro="todos"'));
  assert.match(agenda,/let agendaFiltro = 'minha'/);
  assert.match(agenda,/if \(document.getElementById\('evOutlookSend'\).checked\)/);
  assert.match(agenda,/ele será mantido lá/);
  const client=fs.readFileSync('js/agenda/outlook.js','utf8');assert.doesNotMatch(client,/setInterval|setTimeout|localStorage/);
  const migration=fs.readFileSync('supabase/migrations/20261208141024_agenda_outlook_manual.sql','utf8');
  assert.match(migration,/unique \(empresa_id,user_id,agenda_id\)/);assert.match(migration,/lease_until<now\(\)/);
  assert.doesNotMatch(migration,/create trigger|cron\.schedule/i);
});

test('Connect/Reconnect opens Microsoft synchronously and preserves the filled form',async()=>{
  const handlers={},elements=new Map(),calls=[];
  const node=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',disabled:false,hidden:false,addEventListener:(name,fn)=>{handlers[id+':'+name]=fn;}});return elements.get(id);};
  node('evTitulo').value='Compromisso preenchido';node('evLocal').value='Local preenchido';
  let finish;
  const pending=new Promise(r=>{finish=r;});
  const ctx=vm.createContext({state:{empresaId:'company',user:{id:'user'}},document:{getElementById:node},window:{open:(...args)=>{calls.push(['open',...args]);return null;}},db:{functions:{invoke:async(_n,req)=>{calls.push([req.body.action]);return pending;}}},Date,Error,Number,String});
  vm.runInContext(fs.readFileSync('js/agenda/outlook.js','utf8'),ctx);
  const action=handlers['evOutlookConnect:click']();
  assert.deepEqual(calls[0],['open','https://microsoft.com/devicelogin','_blank','noopener,noreferrer']);
  assert.deepEqual(calls[1],['pending']);assert.equal(node('evOutlookConnect').disabled,true);
  finish({data:{pending:true,flow_id:'same-flow',user_code:'SYNTHETIC'}});await action;
  assert.equal(node('evTitulo').value,'Compromisso preenchido');assert.equal(node('evLocal').value,'Local preenchido');
  assert.equal(node('evOutlookCode').textContent,'SYNTHETIC');assert.match(node('evOutlookStatus').textContent,/continua vinculada/);
  assert.equal(node('evOutlookConnect').disabled,false);assert.equal(calls.length,2);
});
