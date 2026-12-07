import test from 'node:test';import assert from 'node:assert/strict';
import {tribunalDoNumero,normalizarDatajud,consultarDatajud} from '../api/_lib/datajud.mjs';
const n='61006025420268260625';
test('tribunais estadual federal e trabalhista corretos',()=>{
 assert.equal(tribunalDoNumero(n).index,'api_publica_tjsp');
 assert.equal(tribunalDoNumero('00008323520184013202').index,'api_publica_trf1');
 assert.equal(tribunalDoNumero('00008323520185013202').index,'api_publica_trt1');
 assert.throws(()=>tribunalDoNumero(n+'1'));
});
test('somente processo exato; datas canônicas; repetição de instâncias não duplica',()=>{
 const m={nome:'Intimação',codigo:123,dataHora:'2026-12-01T10:00:00-03:00'};
 const data={hits:{hits:[{_source:{numeroProcesso:n,grau:'G1',movimentos:[m,{...m,dataHora:'2026-12-01T13:00:00Z'}]}},{_source:{numeroProcesso:'11111111111111111111',movimentos:[m]}}]}};
 const r=normalizarDatajud(data,n);assert.equal(r.movimentos.length,1);assert.equal(r.movimentos[0].dataHora,'2026-12-01T13:00:00.000Z');assert.equal(r.movimentos[0].isIntimacao,true);
 assert.equal(normalizarDatajud({hits:{hits:[]}},n).found,false);
});
test('falhas oficiais nunca viram processo não encontrado',async()=>{
 for(const status of [401,429,500]) await assert.rejects(consultarDatajud(n,'test',async()=>new Response('{}',{status})),e=>e.status===(status===429?429:502));
 await assert.rejects(consultarDatajud(n,'test',async()=>new Response('{}')),/inválida/);
});
