import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../supabase/functions/agenda-outlook/handler.mjs';
import {unseal} from '../supabase/functions/agenda-outlook/core.mjs';
const company='00000000-0000-0000-0000-000000000001',user='00000000-0000-0000-0000-000000000002';
const agenda='00000000-0000-0000-0000-000000000004';
function setup({member=true,authorized=true,email='me@example.test',transport}={}) {
  const key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const tables={usuarios_empresa:member?[{id:'member',empresa_id:company,user_id:user}]:[],agenda_outlook_connections:[],agenda_outlook_links:[],agenda_outlook_flows:[],agenda_eventos:[]};
  const queries=[];let rpcCalls=0;
  const admin={auth:{getUser:async token=>({data:{user:authorized&&token==='valid'?{id:user,email}:null},error:!authorized})},rpc:async()=>{rpcCalls++;return {data:[]};},from:table=>{
    const filters=[];let op='read',values=null,single=false;
    const q={select(){return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},lte(k,v){filters.push(r=>r[k]<=v);return q;},maybeSingle(){single=true;return q;},update(v){op='update';values=v;return q;},delete(){op='delete';return q;},upsert(v){op='upsert';values=v;return q;},then(resolve,reject){
      queries.push({table,op});
      let rows=tables[table].filter(r=>filters.every(f=>f(r)));
      if(op==='upsert'){const old=tables[table].findIndex(r=>r.empresa_id===values.empresa_id&&r.user_id===values.user_id);if(old>=0)tables[table][old]={...tables[table][old],...values};else tables[table].push({...values});rows=[values];}
      if(op==='update')rows.forEach(r=>Object.assign(r,values));
      if(op==='delete')tables[table]=tables[table].filter(r=>!rows.includes(r));
      return Promise.resolve({data:structuredClone(single?(rows[0]||null):rows),error:null}).then(resolve,reject);
    }};return q;
  }};
  const env=k=>({OUTLOOK_TOKEN_KEY:key,OUTLOOK_CLIENT_ID:'public-client-id',OUTLOOK_TENANT_ID:'tenant',OUTLOOK_ALLOWED_EMAILS:'me@example.test'}[k]||'');
  let calls=[];
  const handler=createHandler({admin,env,transport:async(...a)=>{calls.push(a);if(transport)return transport(...a);throw Error('unexpected transport');}});
  const request=(body,token='valid')=>handler(new Request('https://test.invalid',{method:'POST',headers:{Authorization:token?'Bearer '+token:'',Origin:'https://legal-hub-seven.vercel.app','Content-Type':'application/json'},body:JSON.stringify({empresa_id:company,...body})}));
  return {tables,key,calls,queries,request,handler,rpcCount:()=>rpcCalls};
}
test('invalid authentication, membership and rollout cannot read tokens or call Microsoft',async()=>{
  for (const options of [{authorized:false},{member:false},{email:'other@example.test'}]) {
    const f=setup(options);const r=await f.request({action:'send',confirm:true,agenda_id:agenda,minutes:60});
    assert.ok([401,403].includes(r.status));assert.equal(f.calls.length,0);assert.equal(f.rpcCount(),0);
  }
});
test('status uses session identity, strips all tokens and ignores requested foreign user',async()=>{
  const f=setup();f.tables.agenda_outlook_connections.push({empresa_id:company,user_id:user,email:'me@example.test',calendar_name:'Agenda',token_box:'never-return-this'});
  f.tables.agenda_outlook_connections.push({empresa_id:company,user_id:'other',email:'other@example.test',token_box:'secret-other'});
  const r=await f.request({action:'status',user_id:'other'});assert.equal(r.status,200);
  const data=await r.text();assert.match(data,/me@example.test/);assert.doesNotMatch(data,/never-return|secret-other|other@example.test/);assert.equal(f.calls.length,0);
});
test('explicit confirmation and canonical native event are mandatory before write/lease',async()=>{
  const f=setup();f.tables.agenda_outlook_connections.push({empresa_id:company,user_id:user});
  assert.equal((await f.request({action:'send',agenda_id:agenda,minutes:60})).status,400);
  assert.equal((await f.request({action:'send',confirm:true,agenda_id:agenda,minutes:60,titulo:'injected'})).status,404);
  assert.equal(f.rpcCount(),0);assert.equal(f.calls.length,0);
});
test('authorization start persists encrypted, scoped device code and returns only short user code',async()=>{
  const f=setup({transport:async()=>Response.json({device_code:'synthetic-device-secret',user_code:'TEST-CODE',verification_uri:'https://login.microsoft.com/device',expires_in:900,interval:5})});
  const r=await f.request({action:'connect'});assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.user_code,'TEST-CODE');assert.equal(data.device_code,undefined);
  const row=f.tables.agenda_outlook_flows[0];assert.equal(row.user_id,user);assert.equal(row.empresa_id,company);
  assert.deepEqual(await unseal(row.device_box,f.key,company+':'+user+':device'),{code:'synthetic-device-secret',user_code:'TEST-CODE'});
  assert.equal(f.calls.length,1);assert.match(f.calls[0][0],/devicecode$/);
  assert.equal((await f.request({action:'connect'})).status,409);assert.equal(f.calls.length,1);
});
test('origin, method and other users flow identifiers cannot trigger OAuth',async()=>{
  const f=setup();
  assert.equal((await f.handler(new Request('https://test.invalid',{method:'POST',headers:{Origin:'https://evil.invalid'}}))).status,403);
  assert.equal((await f.handler(new Request('https://test.invalid'))).status,405);
  assert.equal((await f.request({action:'finish',flow_id:agenda})).status,400);
  assert.equal(f.calls.length,0);
});
