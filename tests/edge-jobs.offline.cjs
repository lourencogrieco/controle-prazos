const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
// Run with Node 22.13+ or with TypeScript available on Node 20.
const stripTypes = require('node:module').stripTypeScriptTypes || (source => {
 const ts = require('typescript');
 return ts.transpile(source, {target:ts.ScriptTarget.ES2022});
});
const targets='supabase/functions';
function service(name,db,fetch,key=true){
 const source=fs.readFileSync(targets+'/'+name+'/index.ts','utf8').replace(/^import [^\n]+\n/gm,'');
 const ctx={Deno:{env:{get:k=>k==='RESEND_API_KEY'&&!key?'':'fixture'}},serve:f=>ctx.run=f,createClient:()=>db,console:{log(){},warn(){},error(){}},fetch,Response,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(stripTypes(source),ctx);
 return async()=>{const r=await ctx.run(new Request('https://example.test',{method:'POST',headers:{'X-Job-Secret':'fixture'}}));return [r.status,await r.json()]};
}
function query(result){return new Proxy({then(resolve,reject){return Promise.resolve(result).then(resolve,reject)}},{get(t,k,r){return k==='then'?t.then:()=>r}})}
async function notifications(){
 let attempts=[];
 const row={id:'demo',empresa_id:'demo',prazo:'2026-12-08',responsavel:'Maria A; Jorge B',cliente:'A & B',tipo:'Prazo'};
 const users=['Ma','Maria A','','Jorge B'].map((nome,id)=>({id:String(id),nome,perfil:'advogado',email:id+'@example.test'}));
 const db={from:t=>query({data:t==='prazos_lhub'?[row]:users})};
 const run=service('notificar-prazos',db,async(u,o)=>{attempts.push(o);return Response.json(attempts.length%2?{id:'receipt'}:{},{status:attempts.length%2?200:503})});
 for(let i=0;i<2;i++){const [code,r]=await run();assert.equal(code,502);assert.equal(r.falhas,1);assert.equal(r.emailsEnviados,1)}
 assert.equal(attempts.length,4);assert.equal(attempts[0].headers['Idempotency-Key'],attempts[2].headers['Idempotency-Key']);assert.match(attempts[0].body,/A &amp; B/);
 for(const [key,mock] of [[false,()=>assert.fail()],[true,async()=>Response.json({})]]){const [,r]=await service('notificar-prazos',db,mock,key)();assert.equal(r.emailsEnviados,0);assert.equal(r.ok,false)}
}
async function pje(){
 for(const [label,pages,failRpc,expected] of [
 ['success',[{count:2,items:[{id:1},{id:1}]}],false,200],
 ['bad json',['invalid'],false,502],['missing fields',[{}],false,502],['short page',[{count:54,items:[{id:1}]}],false,502],
 ['retry from next term',[{count:1,items:[{id:1}]},{count:1,items:[{id:1}]}],true,502]]){
 let update=0,rpcs=0,log=null;
 const db={from:t=>t==='pje_config'?{select:()=>query({data:[{id:'demo',empresa_id:'demo',nomes:pages.map((_,i)=>'x'+i)}]}),update(){update++;return query({})}}:{insert:r=>{log=r;return Promise.resolve({})}},
 rpc:(name,args)=>{rpcs++;assert.equal(args.p_rows.length,1);return failRpc&&rpcs===1?{error:{message:'fixture'}}:{data:[{inseridas:1}]}}};
 const run=service('sync-intimacoes',db,async()=>{const item=pages.shift();return item==='invalid'?new Response('invalid'):Response.json(item)});
 const [status,r]=await run();assert.equal(status,expected,label);assert.equal(log.ok,status===200);assert.equal(r.ok,status===200);assert.equal(update,status===200?1:0);
 if(failRpc)assert.equal(rpcs,2);
 }
}
(async()=>{await notifications();await pje();console.log('OK — notifications and PJe, success/partial/retry/recipient/receipt, all offline')})().catch(e=>{console.error(e.message);process.exitCode=1});
