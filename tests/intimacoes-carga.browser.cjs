const assert = require('node:assert/strict');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.chamadas = [];
  window.supabase = {createClient:()=>({
    auth:{getSession:async()=>({data:{session:{access_token:'teste'}}})},
    from: tabela => {
      const q = {select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:[]})};
      return q;
    },
    rpc:async (nome, {p_recibos})=>{
      if (nome!=='destinos_recibos_djen') throw Error('Escrita inesperada');
      chamadas.push(p_recibos.length);
      if (chamadas.length===2) await new Promise(ok=>window.historico=ok);
      return {data:p_recibos.map(r=>({id:r.id,pasta_id:null,arquivado:false}))};
    }
  })};
  const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const publications=Array.from({length:599},(_,n)=>({id:'pub'+n,cnj:'Processo '+n,active:true,
    published:n<35?hoje:'2000-01-01',text:'Exemplo '+n,recibos:[String(n+1)],
    oabs_destinatarias:[n<74?'SP390928':'SP487968'], lawyers:['lourenco']}));
  window.fetch=async(url,op)=>{
    if (op.method!=='GET'||!url.endsWith('path=state')) throw Error('Consulta inesperada');
    if (window.falha) throw Error('Falha simulada');
    return Response.json({meta:{},user:{id:'lourenco'},lawyers:{lourenco:'Teste'},publications,
      tasks:[],distributions:[],filings:[],deadline_decisions:[]});
  };
}, async page=>{
  page.setDefaultTimeout(4500);
  await page.evaluate(()=>{
    state.empresaId='12311f74-21af-4a72-9b60-6a06399e7f87';
    renderDashboard=renderDashboardRiscos;
    NGPrazos.mount(state.empresaId,new Promise(ok=>window.basePronta=ok));
    abrirRisco('intimacoes_pendentes');
    renderDashboard();
  });
  const total=()=>page.textContent('#riskIntimacoesPendentes');
  assert.equal(await total(),'—');
  assert.doesNotMatch(await page.textContent('#tabelaIntimacoes'),/Nenhuma intimação/);
  assert.doesNotMatch(await page.textContent('#intimacoesInfo'),/0 registros/);
  await page.evaluate(()=>basePronta());
  await page.waitForFunction(()=>!!window.historico);
  assert.equal(await total(),'35');
  assert.match(await page.textContent('#intimacoesInfo'),/parcial/);
  assert.equal(await page.locator('[data-lote]').count(),0);
  await page.evaluate(()=>historico());
  await page.waitForFunction(()=>document.querySelector('#riskIntimacoesPendentes').textContent==='74');
  assert.match(await page.textContent('#intimacoesInfo'),/de 74 registros/);
  assert.equal(await page.locator('[data-lote]').count(),25);
  await page.evaluate(async()=>{window.falha=true;await NGPrazos.atualizarDistribuicoes();});
  assert.equal(await total(),'—');
  assert.match(await page.textContent('#intimacoesInfo'),/74 no filtro/);
  await page.evaluate(async()=>{window.falha=false;await NGPrazos.atualizarDistribuicoes();});
  assert.equal(await total(),'74');
  assert.deepEqual(await page.evaluate(()=>chamadas),[35,564]);
  await page.selectOption('#filtroDestinatarioIntimacoes','todos');
  assert.match(await page.textContent('#intimacoesInfo'),/de 599 registros/);
  await page.evaluate(()=>{
    _reconstruirIndicePastas([]);
    NGPrazos.mount(state.empresaId,Promise.resolve(true));
    document.getElementById('filtroDestinatarioIntimacoes').value='meu';
  });
  await page.waitForFunction(()=>NGPrazos.fonteIntimacoes()?.destinos.size===599 && !NGPrazos.avisoIntimacoes());
  assert.equal(await total(),'74');
  assert.deepEqual(await page.evaluate(()=>chamadas),[35,564],'a primeira carga reaproveita o índice sem repetir consultas');
  console.log('OK: consulta lenta, hoje antes do histórico, 74 pessoais, 599 da equipe, falha e recuperação.');
}).catch(e=>{console.error(e);process.exitCode=1;});
