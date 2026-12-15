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
    from: () => { throw Error('Não consultar registros um a um'); },
    rpc:async (op,args)=>{
      if(op==='baixar_intimacoes_lote') {
        const itens=args.p_itens;
        gravacoes.push([op,itens.map(i=>i.id)]);
        if(window.offline) throw Error('Sem conexão');
        if(window.esperar) await new Promise(resolve=>window.libera=resolve);
        return {data:itens.map(i=>{
          const r=registros.find(x=>x.id===i.id);
          if(r?.status_lhub==='prazo_agendado') return {recibo:i.id,situacao:r.status_lhub,resultado:'conferir'};
          if(i.id==='6') return {recibo:i.id,resultado:'erro'};
          if(i.so_vps) window.ultimoVps=i;
          return {recibo:i.id,situacao:'cumprida',resultado:'baixada'};
        }).reverse()};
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
  await page.evaluate(()=>{atualizarIntimacoesEmTempoReal=()=>{};});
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
  assert.deepEqual(await ver(),[['baixar_intimacoes_lote',['4','5','6','7']]]);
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
  assert.deepEqual((await ver()).at(-1),['baixar_intimacoes_lote',['99']]);
  assert.deepEqual(await page.evaluate(()=>ultimoVps.recibos),['99','98']);
  await page.selectOption('[data-intimacao-id="99"] select','pendente');
  assert.deepEqual((await ver()).at(-1),['atualizar_status_intimacao','99','pendente']);
  await page.evaluate(()=>{
    window.esperar=true;
    state.intimacoes=Array.from({length:25},(_,n)=>({id:String(101+n),status:'pendente',texto:'Exemplo',
      processo:'Processo '+n,dataPublicacao:'2099-05-05',soVps:true}));
    NGPrazos={};
    renderIntimacoesAba();
  });
  await todos.check();
  await acao.click();
  await modal.locator('[data-confirmar]').evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>!!window.libera);
  assert.equal(await modal.locator('[data-confirmar]').isDisabled(),true);
  assert.equal((await ver()).length,4);
  assert.deepEqual((await ver()).at(-1),['baixar_intimacoes_lote',Array.from({length:25},(_,n)=>String(101+n))]);
  await page.evaluate(()=>libera());
  await modal.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>state.intimacoes.filter(x=>x.status==='cumprida').length),25);
  await page.evaluate(()=>{
    window.offline=true;
    state.intimacoes[0].status='pendente';
    renderIntimacoesAba();
  });
  await todos.check();
  await acao.click();
  await modal.locator('[data-confirmar]').click();
  await modal.getByText(/não confirmou/).waitFor();
  assert.equal(await page.evaluate(()=>state.intimacoes[0].status),'pendente');
  assert.equal((await ver()).length,5);
  console.log('OK: 25 em uma chamada, clique repetido, filtros, cancelamento, falha parcial, VPS, baixa individual e conexão perdida.');
}).catch(e=>{console.error(e);process.exitCode=1;});
