import test from 'node:test';import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/legalhub-backup-manifest/core.mjs';
const secret='fixture-'.repeat(8),office='12311f74-21af-4a72-9b60-6a06399e7f87';
function fixture(objects=[]){let calls=0;return {get calls(){return calls;},rpc:async()=>{calls++;return {data:JSON.stringify({office,storage_objects:objects})};},storage:{from:()=>({createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'https://fixture.test/'+path}))})})}};}
function req(key=secret){return new Request('https://fixture.test',{method:'POST',headers:{'x-legalhub-backup-key':key}});}
test('backup sem credencial não consulta dados e não revela detalhes',async()=>{const c=fixture();assert.equal((await handler(req('errada'),secret,c)).status,401);assert.equal(c.calls,0);});
test('backup usa somente snapshot fixo e links de leitura dos objetos da empresa',async()=>{const c=fixture([{bucket_id:'documentos',name:office+'/exemplo.pdf'}]);const r=await handler(req(),secret,c);assert.equal(r.status,200);assert.equal((await r.json()).files.length,1);assert.equal(c.calls,1);});
test('objeto de outra empresa ou falha de assinatura invalida a cópia',async()=>{assert.equal((await handler(req(),secret,fixture([{bucket_id:'documentos',name:'outra/pasta'}]))).status,503);const c=fixture([{bucket_id:'documentos',name:office+'/x'}]);c.storage.from=()=>({createSignedUrls:async()=>({error:'fail'})});assert.equal((await handler(req(),secret,c)).status,503);});

test('snapshot em texto preserva número maior que precisão do JavaScript',async()=>{const c=fixture();const raw='{"office":"'+office+'","storage_objects":[],"value":9007199254740993}';c.rpc=async()=>({data:raw});const r=await handler(req(),secret,c);assert.equal((await r.json()).snapshot,raw);});
