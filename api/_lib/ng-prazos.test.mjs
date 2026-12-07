import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../ng-prazos.js',import.meta.url),'utf8');
const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const original=global.fetch;let called=0;
global.fetch=async(url,opts)=>{called++;assert.equal(url,'https://prazos.ngadvogados.com.br/api/legalhub/state');assert.equal(opts.headers.Authorization,'Bearer test');return new Response('{"tasks":[]}',{status:200,headers:{'Content-Type':'application/json'}})};
try{
 assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=state'))).status,401);
 assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=../../secrets',{headers:{Authorization:'Bearer test'}}))).status,404);
 assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=state',{headers:{Origin:'https://evil.test',Authorization:'Bearer test'}}))).status,403);
 const r=await handler(new Request('https://hub.test/api/ng-prazos?path=state',{headers:{Authorization:'Bearer test'}}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{tasks:[]});assert.equal(called,1);
 assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=integrations/publications',{method:'POST',headers:{Authorization:'Bearer test'}}))).status,404);
 global.fetch=async(url,opts)=>{assert.equal(opts.redirect,'manual');return new Response('',{status:302,headers:{Location:'https://other.invalid'}})};assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=state',{headers:{Authorization:'Bearer test'}}))).status,502);
 global.fetch=async()=>new Response('<html>upstream down</html>',{status:502});assert.equal((await handler(new Request('https://hub.test/api/ng-prazos?path=state',{headers:{Authorization:'Bearer test'}}))).status,502);
 console.log('NG Prazos proxy: autenticação, origem, escopo, encaminhamento e falha do upstream: OK');
}finally{global.fetch=original;}
