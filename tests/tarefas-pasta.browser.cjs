const assert = require('node:assert/strict');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.linhas = [
    {id:'indireta', intimacao_id:'aviso', titulo:'Revisão',tipo:'Outro',status:'pendente',responsavel:'Ana Exemplo'},
    {id:'externa', pasta_id:'B',intimacao_id:'aviso',titulo:'Outra revisão',tipo:'Outro',status:'pendente',responsavel:'Pessoa Externa'},
    {id:'solta',titulo:'Geral',status:'pendente'}
  ].map(r=>({...r,empresa_id:'teste'}));
  window.supabase = {createClient:()=>({channel:()=>({
    on(_evento, config, tratar){if(config.table==='tarefas_lhub') window.receberTarefa=tratar; return this;},
    subscribe(){return this;}
  }),from(tabela) {
    if (tabela !== 'tarefas_lhub') throw Error(tabela);
    let inclusao, alteracao;
    const campos = {};
    return {insert(r){inclusao=r;return this;}, update(r){alteracao=r;return this;},
      eq(k,v){campos[k]=v;return this;},select(){return this;},async single(){
        if (inclusao) {
          if (linhas.some(l=>l.id===inclusao.id)) return {error:{code:'23505'}};
          linhas.push({...inclusao}); if(window.perder){window.perder=false;return {error:{message:'Sem confirmação'}};}
          return {data:inclusao};
        }
        const linha = linhas.find(r=>Object.entries(campos).every(([k,v])=>r[k]===v));
        if (!linha) throw Error('Registro não encontrado');
        if (alteracao && window.falhar){window.falhar=false;return {error:{message:'Falha simulada'}};}
        if (alteracao) Object.assign(linha, alteracao);
        return {data:{...linha}};
      }};
  }})};
}, async page => {
  await page.evaluate(()=>{
    state.tarefas=linhas.map(dbParaTarefa);state.intimacoes=[{id:'aviso',pastaId:'A'}];abrirTeste('A','tarefas');
  });
  const total=()=>page.locator('#ptabTarefasCount').textContent();
  const quadro=page.locator('#ptab-tarefas');
  assert.equal(await total(),'1 tarefa');
  assert.deepEqual(await quadro.locator('[data-id]').evaluateAll(els=>els.map(e=>e.dataset.id)),['indireta']);
  await quadro.getByRole('button',{name:'+ Nova tarefa'}).click();
  assert.equal(await page.locator('#tarefaPastaSelect').inputValue(),'A');
  await page.evaluate(()=>{
    tTitulo.value='Petição fictícia';tTipo.value='Pesquisa jurídica';tDescricao.value='Revisar cálculo';
    const sel=document.querySelector('#tarefaRespPicker select');
    for(const v of ['Ana Exemplo','Rui Exemplo']) {sel.value=v;sel.dispatchEvent(new Event('change'));}
    window.perder=true;novaTarefaForm.requestSubmit();
  });
  await page.waitForFunction(()=>!btnSalvarTarefa.disabled);
  await page.evaluate(()=>novaTarefaForm.requestSubmit());
  await page.waitForFunction(()=>ptabTarefasCount.textContent==='2 tarefas');
  await page.evaluate(()=>{
    pastaTarefaBusca.value='calculo';pastaTarefaBusca.dispatchEvent(new Event('input'));
    pastaTarefaTipo.value='pesquisa juridica';pastaTarefaTipo.dispatchEvent(new Event('change'));
    pastaTarefaResp.value='rui exemplo';pastaTarefaResp.dispatchEvent(new Event('change'));
    pastaTarefaStatus.value='abertas';pastaTarefaStatus.dispatchEvent(new Event('change'));
  });
  assert.equal(await total(),'1 tarefa');
  assert.doesNotMatch(await page.locator('#pastaTarefaResp').textContent(),/Externa/);
  const mudar = () => page.evaluate(()=>{const s=ptabTarefPendentes.querySelector('.tarefa-status-sel');s.value='concluida';s.dispatchEvent(new Event('change'));});
  await page.evaluate(()=>{window.falhar=true;}); await mudar();
  await page.waitForFunction(()=>ptabTarefPendentes.querySelector('.tarefa-status-sel')?.value==='pendente');
  await mudar(); await page.waitForFunction(()=>ptabTarefasCount.textContent==='0 tarefas');
  await page.evaluate(()=>{pastaTarefaStatus.value='Concluída';pastaTarefaStatus.dispatchEvent(new Event('change'));});
  assert.equal(await quadro.locator('#ptabTarefConcluidas .tarefa-card').count(),1);
  await page.evaluate(()=>abrirTeste('B','tarefas'));assert.equal(await total(),'1 tarefa');
  assert.equal(await quadro.locator('[data-id]').getAttribute('data-id'),'externa');
  await page.evaluate(()=>{state.tarefas=linhas.map(dbParaTarefa);abrirTeste('A','tarefas');});
  assert.equal(await total(),'2 tarefas');
  assert.deepEqual(await page.evaluate(()=>linhas.map(r=>r.status)),['pendente','pendente','pendente','concluida']);
  await page.evaluate(()=>{
    _iniciarRealtime();
    receberTarefa({eventType:'UPDATE',new:{...linhas[0],status:'concluida'}});
  });
  await page.waitForFunction(()=>ptabTarefCountConc.textContent==='2');
  assert.equal(await total(),'2 tarefas');
  console.log('Aprovados cadastro com reenvio, vínculo pela pasta/intimação, filtros combinados, falha de gravação e conclusão persistida.');
}).catch(e=>{console.error(e);process.exitCode=1;});
