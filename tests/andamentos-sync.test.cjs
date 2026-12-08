const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// The synchronization is isolated from production services: both HTTP and DB
// are controlled fixtures. No real movement, deadline or receipt is created.
function setup({reloadError = false, saveError = false, upstreamStatus = 200, partial = false, changePasta = false} = {}) {
  const previous = [{id:'manual-existing', nome:'Manifestação manual'}];
  const state = {currentPastaId:'one',empresaId:'office',pastas:[{id:'one',processo:'1234567-00.2026.8.26.0001'}],andamentosCNJ:previous};
  const toasts = [], writes = []; let renders = 0;
  const button = {disabled:false,textContent:'↻ Sincronizar CNJ'}, info = {textContent:'',title:''};
  const row = {id:'official',nome:'Distribuição',data_hora:'2026-12-07T10:00:00Z'};
  const db = {
    async rpc(name, payload) {writes.push({name,payload});return saveError ? {data:null,error:{message:'save unavailable'}} : {data:{inserted:1},error:null};},
    from(table) {
      const query = {select(){return query;},eq(){return query;},order(){return this;},limit(){return this;},then(resolve){if(changePasta)state.currentPastaId='two';return resolve(reloadError?{data:null,error:{message:'read unavailable'}}:{data:[row],error:null});},async maybeSingle(){return {data:null,error:null};}};
      return query;
    },
  };
  const context = {state, db, document:{getElementById:id=>id==='btnSyncCNJ'?button:info},toast:(text,kind)=>toasts.push({text,kind}),proxyFetch:async()=>({ok:upstreamStatus===200,status:upstreamStatus,json:async()=>({movimentos:[{nome:'Distribuição'}],complete:!partial,error:upstreamStatus===200?undefined:'DataJud indisponível'})}),montarAndamentosComIntimacoesVinculadas:rows=>rows,renderAndamentosNasInstancias:()=>renders++,console:{error(){}},Date};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('js/mappers.js','utf8'),context);
  const source = fs.readFileSync('js/andamentos/datajud.js','utf8');
  const extract = name => {const a=source.indexOf('async function '+name+'(');assert.notEqual(a,-1);return source.slice(a,source.indexOf('\n}\n',a)+3);};
  vm.runInContext(extract('sincronizarAndamentos')+'\n'+extract('carregarStatusDatajud'),context);
  return {context, previous, state, writes, toasts, button, renders:()=>renders};
}

test('erro ao reler após gravar preserva a lista anterior e informa que a gravação ocorreu',async()=>{
  const s=setup({reloadError:true});await s.context.sincronizarAndamentos();
  assert.equal(s.writes.length,1);assert.equal(s.state.andamentosCNJ,s.previous);assert.equal(s.renders(),0);
  assert.match(s.toasts.at(-1).text,/salvos.*(?:recarregar|atualizar)/i);assert.equal(s.button.disabled,false);
});
test('resposta parcial permanece parcial e movimentos só aparecem após confirmação de gravação',async()=>{
  const s=setup({partial:true});await s.context.sincronizarAndamentos();
  assert.equal(s.writes[0].payload.p_payload.status,'partial');assert.equal(s.renders(),1);assert.equal(s.state.andamentosCNJ[0].id,'official');assert.match(s.toasts.at(-1).text,/Consulta parcial/);
});
test('falha de gravação não anuncia sucesso nem limpa a tela',async()=>{
  const s=setup({saveError:true});await s.context.sincronizarAndamentos();assert.equal(s.state.andamentosCNJ,s.previous);assert.equal(s.renders(),0);assert.match(s.toasts.at(-1).text,/Erro ao salvar/);
});
test('resposta de pasta anterior não substitui a pasta aberta durante a consulta',async()=>{
  const s=setup({changePasta:true});await s.context.sincronizarAndamentos();assert.equal(s.state.currentPastaId,'two');assert.equal(s.state.andamentosCNJ,s.previous);assert.equal(s.renders(),0);
});
test('falha de consulta preserva movimentos e não é interpretada como lote vazio',async()=>{
  const s=setup({upstreamStatus:503});await s.context.sincronizarAndamentos();assert.equal(s.writes[0].payload.p_payload.status,'error');assert.equal(s.state.andamentosCNJ,s.previous);assert.equal(s.renders(),0);
});
