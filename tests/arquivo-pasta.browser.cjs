const assert = require('node:assert/strict');
const testarPasta = require('./pasta-laboratorio.cjs');

testarPasta(() => {
  window.fichas = ['A','B'].map(id => ({
    id, empresa_id:'teste', numero:'10/2099-'+id, cliente:'Teste '+id,
    categoria:'Judicial',status:'ativo',observacoes:'Preservar'
  }));
  window.gravacoes = [];
  window.supabase = {createClient: () => ({from(table) {
    if (table!=='pastas') throw Error('Acesso inesperado: '+table);
    const filtros={};
    let campos;
    const registros=()=>fichas.filter(p=>Object.entries(filtros).every(([k,v])=>p[k]===v));
    const q={
      select(){return q;},order(){return q;},eq(k,v){filtros[k]=v;return q;},
      update(patch){campos=patch;return q;},
      range(){return {data:structuredClone(registros()),count:registros().length};},
      maybeSingle(){
        const [p]=registros();
        if (!p) return {data:null};
        gravacoes.push({campos,filtros});
        return {data:structuredClone(Object.assign(p,campos))};
      }
    };
    return q;
  }})};
}, async page=>{
  page.setDefaultTimeout(4500);
  const estado=page.locator('#filtroSituacaoPasta');
  const botao=page.locator('#pastaArquivoBtn');
  const lista=page.locator('#tabelaPastasBody tr[data-pasta-id]');
  await page.evaluate(async()=>{navegarPara('pastas'); await renderPastaList();});
  assert.equal(await estado.inputValue(),'ativo');
  assert.equal(await lista.count(),2);
  await lista.first().click();
  page.once('dialog',d=>d.dismiss());
  await botao.click();
  assert.equal(await page.evaluate(()=>gravacoes.length),0);
  page.once('dialog',d=>d.accept());
  await botao.click();
  assert.equal(await botao.textContent(),'Reativar pasta');
  assert.deepEqual(await page.evaluate(()=>gravacoes),[{campos:{status:'arquivado'},filtros:{empresa_id:'teste',id:'A',status:'ativo'}}]);
  await page.click('#btnVoltarPastas');
  assert.equal(await lista.count(),1);
  assert.equal(await lista.first().getAttribute('data-pasta-id'),'B');
  await estado.selectOption('arquivado');
  assert.equal(await lista.count(),1);
  assert.match(await lista.first().textContent(),/Arquivada/);
  await lista.first().click();
  assert.equal(await page.locator('#pastaSituacaoDetalhe').textContent(),'Arquivada');
  page.once('dialog',d=>d.accept());
  await botao.click();
  assert.equal(await botao.textContent(),'Arquivar pasta');
  assert.deepEqual(await page.evaluate(()=>fichas.map(p=>[p.status,p.observacoes])),[['ativo','Preservar'],['ativo','Preservar']]);
  await page.evaluate(()=>{fichas[0].status='suspenso';});
  page.once('dialog',d=>d.accept());
  await botao.click();
  assert.equal(await page.evaluate(()=>fichas[0].status),'suspenso');
  assert.equal(await page.evaluate(()=>gravacoes.length),2);
  console.log('OK: arquivamento e reativação, cancelamento, filtros e edição concorrente.');
}).catch(error=>{console.error(error);process.exitCode=1;});
