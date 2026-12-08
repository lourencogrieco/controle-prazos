import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {graphEvent,hashPayload} from '../supabase/functions/agenda-outlook/core.mjs';
import {remoteProjection} from '../supabase/functions/agenda-outlook/projection.mjs';
import {reconcileOne} from '../supabase/functions/agenda-outlook/reconcile.mjs';
import {createPullHandler} from '../supabase/functions/agenda-outlook-pull/handler.mjs';
async function fixture() {
  const event={id:'native',data:'2026-12-14',hora:'14:00:00',titulo:'Compromisso sintético',tipo:'Reunião',local:'Local original',responsavel:'Responsável original',participantes:'Outra pessoa'};
  const payload=graphEvent(event,60),link={id:'link',remote_id:'remote',duration_minutes:60,last_hash:await hashPayload(payload),remote_hash:await hashPayload(remoteProjection(payload))};
  const remote={id:'remote',...payload};let changes=[],patches=[],calls=[],missing=false,fail=null,accept=true;
  const store={persist:async p=>{patches.push(p);Object.assign(link,p);},apply:async c=>{if(!accept)return false;changes.push(c);Object.assign(event,c.after||{}, {outlook_deleted_at:c.kind==='deleted'?'2026-12-08T12:00:00Z':null});Object.assign(link,{last_hash:c.hash,remote_hash:c.remoteHash,duration_minutes:c.minutes});return true;}};
  const call=async path=>{calls.push(path);if(fail)throw fail;if(missing){const e=Error('notfound');e.graphStatus=404;throw e;}return remote;};
  let now=Date.parse('2026-12-08T12:00:00Z');
  return {event,link,remote,changes,patches,calls,store,run:()=>reconcileOne({event,link,call,store,clock:()=>now}),advance:n=>now+=n,setMissing:v=>missing=v,setFailure:e=>fail=e,rejectApply:()=>accept=false};
}
test('automatic return updates only linked native fields, preserves responsibility and does not write Graph',async()=>{
  const f=await fixture();f.remote.subject='Alterado no Outlook';f.remote.start.dateTime='2026-12-15T15:00:00';f.remote.end.dateTime='2026-12-15T16:00:00';f.remote.location={displayName:'Novo local'};
  assert.equal((await f.run()).state,'updated');assert.equal(f.event.titulo,'Alterado no Outlook');assert.equal(f.event.data,'2026-12-15');
  assert.equal(f.event.hora,'15:00:00');assert.equal(f.event.local,'Novo local');assert.equal(f.event.responsavel,'Responsável original');assert.equal(f.event.participantes,'Outra pessoa');
  assert.equal((await f.run()).state,'unchanged');assert.equal(f.changes.length,1);
  assert.ok(f.calls.every(p=>p.startsWith('/me/events/remote?')));
});
test('deletion requires two real 404 results inside the hourly check and preserves an audit snapshot',async()=>{
  const f=await fixture();f.setMissing(true);assert.equal((await f.run()).state,'deleted');assert.equal(f.calls.length,2);assert.equal(f.changes.length,1);assert.equal(f.changes[0].before.id,'native');
  assert.ok(f.event.outlook_deleted_at);assert.equal((await f.run()).state,'unchanged');assert.equal(f.changes.length,1);
});
test('outages, authentication errors and permission errors never remove a native event',async()=>{
  for(const message of ['401','403','429','503','timeout']){const f=await fixture();f.setFailure(Error(message));await assert.rejects(f.run());assert.equal(f.changes.length,0);assert.equal(f.link.missing_since,undefined);}
});
test('unexported local edits survive unchanged remote and conflicting edit/delete',async()=>{
  const f=await fixture();f.event.titulo='Mudança local não enviada';assert.equal((await f.run()).state,'unchanged');
  f.remote.subject='Mudança remota';assert.equal((await f.run()).state,'conflict');assert.equal(f.changes.length,0);
  f.setMissing(true);await f.run();f.advance(300000);assert.equal((await f.run()).state,'conflict');assert.equal(f.changes.length,0);
});
test('compare-and-swap rejection preserves edits arriving while Graph is being read',async()=>{
  const f=await fixture();f.remote.subject='Nova versão';f.rejectApply();assert.equal((await f.run()).state,'conflict');assert.equal(f.changes.length,0);
});
test('restoring the original Outlook event restores the same native ID; no duplicate',async()=>{
  const f=await fixture();f.setMissing(true);await f.run();f.advance(300000);await f.run();
  f.setMissing(false);assert.equal((await f.run()).state,'restored');assert.equal(f.event.id,'native');assert.equal(f.event.outlook_deleted_at,null);
});
test('unsupported duration/timezone is a conflict, not data loss or a deletion',async()=>{
  const f=await fixture();f.remote.end.dateTime='2026-12-14T14:22:00';assert.equal((await f.run()).state,'conflict');assert.equal(f.changes.length,0);
  f.remote.start.timeZone='unknown';assert.equal((await f.run()).state,'conflict');assert.equal(f.changes.length,0);
});
test('worker is private, bounded and cannot be called by browsers or unauthenticated clients',async()=>{
  let databaseCalls=0;const handler=createPullHandler({env:k=>k==='OUTLOOK_PULL_KEY'?'synthetic':'' ,admin:{from:()=>{databaseCalls++;throw Error('must not read');}},transport:()=>{throw Error('must not call Graph');}});
  const r=await handler(new Request('https://test.invalid',{method:'POST',body:'{"mode":"run"}'}));assert.equal(r.status,401);
  const browser=await handler(new Request('https://test.invalid',{method:'POST',headers:{origin:'https://legal-hub-seven.vercel.app','x-legalhub-outlook-key':'synthetic'},body:'{"mode":"run"}'}));assert.equal(browser.status,401);
  assert.equal(databaseCalls,0);
});
test('ordinary pull is read-only and soft exclusions are filtered on load/realtime',()=>{
  const worker=fs.readFileSync('supabase/functions/agenda-outlook-pull/handler.mjs','utf8');
  assert.match(worker,/reconcileOne\(\{link,event,call:path=>call\(path\)/);assert.doesNotMatch(worker,/calendarView|\/me\/events\?/);
  assert.match(fs.readFileSync('js/mappers.js','utf8'),/filter\(e => !e.outlook_deleted_at\)/);
  assert.match(fs.readFileSync('js/realtime.js','utf8'),/novo.outlook_deleted_at/);
  const migration=fs.readFileSync('supabase/migrations/20261208143359_agenda_outlook_retorno_automatico.sql','utf8');
  assert.match(migration,/to_jsonb\(n\)<>p_before/);assert.match(migration,/sync_history=sync_history\|\|/);assert.doesNotMatch(migration,/delete from public.agenda_eventos/i);
});

test('hourly job refuses database/calendar work outside 7h–20h São Paulo, including missed runs',async()=>{
  for(const stamp of ['2026-12-08T09:00:00Z','2026-12-09T00:00:00Z']){
    const handler=createPullHandler({env:k=>k==='OUTLOOK_PULL_KEY'?'synthetic':'',admin:{from:()=>{throw Error('no work outside window');}},now:()=>new Date(stamp)});
    const r=await handler(new Request('https://test.invalid',{method:'POST',headers:{'x-legalhub-outlook-key':'synthetic'},body:'{"mode":"run"}'}));
    assert.equal(r.status,200);assert.equal((await r.json()).skipped_outside_window,true);
  }
  const timer=fs.readFileSync('ops/outlook/ng-legalhub-outlook.timer','utf8');assert.match(timer,/07\.\.20:00:00 America\/Sao_Paulo/);assert.match(timer,/Persistent=false/);
});
