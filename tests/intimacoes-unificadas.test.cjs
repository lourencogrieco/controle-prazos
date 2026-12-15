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

test('cada OAB vê só os seus atos; o ato de dois advogados aparece uma vez na equipe', () => {
  const fonte=exemplo();
  fonte.dados.publications[0].oabs_destinatarias=['SP487968','SP272305'];
  const nativas=[{id:'99',oabsDestinatarias:['SP390928'],status:'pendente'}, {id:'100',status:'cumprida'}];
  const caixa=ctx.unificarIntimacoes(nativas,fonte);
  const filtrar=(filtro,perfil)=>caixa.filter(i=>ctx.intimacaoNoEscopo(i,filtro,perfil)).map(i=>i.id).join(',');
  assert.equal(filtrar('meu','lourenco'),'99');
  assert.equal(filtrar('meu','lucca'),'71'); assert.equal(filtrar('meu','jeronimo'),'71');
  assert.equal(filtrar('lucca','lourenco'),'71');
  assert.equal(caixa.filter(i=>ctx.intimacaoNoEscopo(i,'todos','lucca')).length,3);
  assert.equal(filtrar('sem_identificacao','lucca'),'100');
  assert.deepEqual(Array.from(ctx.oabsDoAtoOficial({destinatarioadvogados:[{advogado:{numero_oab:'0487.968',uf_oab:'sp'}},
    {advogado:{numero_oab:'487968',uf_oab:'RJ'}}]})),['SP487968']);
  assert.equal(ctx.oabsDoAtoOficial({}),null);
});

test('índice inicial preserva vínculo manual, bloqueio, arquivos, incidentes e ambiguidades',()=>{
  const principal='0000000-00.2099.0.00.0001', recurso='0000000-00.2099.0.00.0002',
    incidente='0000000-00.2099.0.00.0003', outro='0000000-00.2099.0.00.0004';
  const pastas=[{id:'a',processo:principal,processosVinculados:[
    {tipo:'Recurso',numero:recurso},{tipo:'Incidente',numero:incidente}]},{id:'b',processo:recurso}];
  const ler=ctx.indiceInicialDJEN(pastas,[
    {pasta_id:'a',numero_processo:principal},{pasta_id:'a',numero_processo:principal},
    {pasta_id:'b',numero_processo:outro},{pasta_id:'ausente',numero_processo:outro}],
    [{id:5,pastaId:null},{id:6,pastaId:'b'},{id:7,status:'arquivada'}],new Set(['8']));
  const mapa=ler([principal,recurso,incidente,outro,principal,principal,principal,principal,'PAD 12']
    .map((cnj,i)=>({cnj,recibos:[String(i+1)]})));
  assert.deepEqual(Array.from(mapa.values(),r=>r.pasta_id),['a',null,'a','b',null,'b',undefined,'a',null]);
  assert.deepEqual(Array.from(mapa.values()).filter(r=>r.arquivado).map(r=>r.id),['7','8']);
});
