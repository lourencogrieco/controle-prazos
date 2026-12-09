const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('js/intimacoes-unificadas.js','utf8'),ctx);
function exemplo() {
  const p = {id:'grupo',recibos:['71','72'],active:1,cnj:'2222222-22.2026.8.26.0001',published:'2026-12-01',
    text:'Ato sobre o cumprimento',documento:{siglaTribunal:'TJSP'}};
  return {dados:{publications:[p],deadline_decisions:[{publication_id:p.id,status:'review',reason:'Conferir destinatário'}],tasks:[]},
    destinos:new Map(p.recibos.map(id => [id,{id,pasta_id:'pasta'}])),arquivadas:new Set()};
}
test('PJe 403, dois recibos da VPS e chegada posterior pelo PJe produzem um ato do cumprimento', () => {
  const fonte = exemplo();
  const [vps] = ctx.unificarIntimacoes([],fonte);
  assert.equal(vps.soVps,true); assert.equal(vps.pastaId,'pasta'); assert.equal(vps.processo,fonte.dados.publications[0].cnj);
  const nativa = {...vps,id:72,soVps:false};
  const ambos = ctx.unificarIntimacoes([nativa],fonte);
  assert.equal(ambos.length,1); assert.equal(ambos[0].id,72); assert.equal(ambos[0].conferirPrazo,true);
  fonte.dados.tasks.push({id:'prazo',publication_id:'grupo',sync:'synced'});
  assert.equal(ctx.unificarIntimacoes([nativa],fonte)[0].conferirPrazo,false);
  assert.equal(fonte.dados.tasks.length,1);
});
test('outro ato no mesmo processo continua independente, arquivo pessoal preserva história, arquivo definitivo prevalece', () => {
  const fonte = exemplo();
  const outro = {id:'99',processo:fonte.dados.publications[0].cnj,status:'pendente'};
  fonte.arquivadas.add('grupo');
  const atos = ctx.unificarIntimacoes([outro],fonte);
  assert.equal(atos.length,2); assert.equal(atos.filter(i=>i.arquivoPessoal).length,1);
  fonte.destinos.get('72').arquivado=true;
  assert.deepEqual(Array.from(ctx.unificarIntimacoes([outro],fonte),i=>i.id),['99']);
});
