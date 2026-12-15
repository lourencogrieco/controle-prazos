const assert = require('node:assert/strict');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.gravacoes = [];
  window.registros = Array.from({length:29}, (_,n) => ({
    id:String(n+1), numero_processo:'Processo ' + Math.floor(n/2),
    data_disponibilizacao:'2099-05-06', texto:'Ato ' + n,
    status_lhub:['cumprida','arquivada','prazo_agendado'][n] || 'pendente'
  }));
  window.supabase = {createClient:()=>({
    from: table => {
      let id;
      const q = {select:()=>q,eq:(k,x)=>{ if(k==='id') id=x; return q; },
        single:async()=>({data:window.registros.find(x=>x.id===id)})};
      return q;
    },
    rpc:async (op,args)=>{
      if(op==='garantir_recibo_intimacao') {
        window.registros.push({id:args.p_item.id,numero_processo:args.p_item.cnj,
          data_disponibilizacao:args.p_item.data,texto:args.p_item.texto,status_lhub:'pendente'});
        return {error:null};
      }
      const id=args.p_intimacao_id;
      window.gravacoes.push([op,id,args.p_status]);
      if(id==='6') return {error:{message:'Erro simulado'}};
      return {data:[{id,status_lhub:args.p_status}]};
    }
  })};
},async page=>{
  page.setDefaultTimeout(4000);
  await page.evaluate(()=>{
    state.intimacoes=registros.map(dbParaIntimacao);
    state.prazos=[{id:'prazo',status:'pendente'}];
    state.tarefas=[{id:'tarefa',status:'pendente'}];
    navegarPara('atividades',{aba:'intimacoes'});
  });
  const ver = () => page.evaluate(()=>window.gravacoes);
  const marcar=id=>page.locator('[data-lote="'+id+'"]').check();
  const todos=page.locator('#selecionarIntimacoes'), acao=page.locator('#baixarIntimacoes');
  const modal=page.locator('#confirmarLoteIntimacoes');
  await todos.check();
  assert.equal(await page.locator('[data-lote]:checked').count(),23);
  await page.click('#paginacaoIntimacoes [data-proxima]');
  assert.ok(await acao.isDisabled());
  await page.click('#paginacaoIntimacoes [data-anterior]');
  await marcar(4);
  await page.fill('#buscaIntimacoes','Processo 2');
  assert.ok(await acao.isDisabled());
  await todos.check();
  assert.equal(await page.locator('[data-lote]:checked').count(),2);
  await page.click('#limparLoteIntimacoes');
  await page.fill('#buscaIntimacoes','');
  for (const id of [4,5,6,7]) await marcar(id);
  await acao.click();
  await modal.locator('[data-cancelar]').click();
  assert.deepEqual(await ver(),[]);
  await acao.click();
  await page.evaluate(()=>{registros[6].status_lhub='prazo_agendado';});
  await modal.locator('[data-confirmar]').click();
  await modal.getByText(/2 de 4 baixadas/).waitFor();
  assert.deepEqual(await ver(),['4','5','6'].map(id=>['atualizar_status_intimacao',id,'cumprida']));
  assert.equal(await modal.locator('li:visible').count(),2);
  await modal.locator('[data-cancelar]').click();
  assert.equal(await page.locator('[data-intimacao-id="7"] select').inputValue(),'prazo_agendado');
  assert.deepEqual(await page.evaluate(()=>[state.prazos[0].status,state.tarefas[0].status]),['pendente','pendente']);
  await page.evaluate(()=>{
    const fonte={dados:{publications:[{id:'ato',recibos:['99','98'],text:'Teste',cnj:'Processo fictício',active:true,published:'2099-05-07'}],tasks:[],deadline_decisions:[]},
      destinos:new Map([['99',{pasta_id:null}],['98',{pasta_id:null}]]),arquivadas:new Set()};
    window.NGPrazos={fonteIntimacoes:()=>fonte};
    renderIntimacoesAba();
  });
  await marcar(99);
  await acao.click();
  await modal.locator('[data-confirmar]').click();
  await modal.waitFor({state:'hidden'});
  assert.deepEqual((await ver()).slice(3),[['atualizar_status_intimacao','99','cumprida']]);
  await page.selectOption('[data-intimacao-id="99"] select','pendente');
  assert.deepEqual((await ver()).at(-1),['atualizar_status_intimacao','99','pendente']);
  console.log('OK: seleção, páginas, filtros, cancelamento, falha parcial, status concorrente, VPS e baixa individual.');
}).catch(e=>{console.error(e);process.exitCode=1;});
