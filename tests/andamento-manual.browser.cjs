const assert = require('node:assert/strict');
const testarPasta = require('./pasta-laboratorio.cjs');

testarPasta(() => {
  window.lancamentos = [];
  window.supabase = {createClient: () => ({from(tabela) {
    const filtros = {};
    return {
      async insert(row) {
        if (tabela !== 'andamentos_processo') throw Error('Tabela inesperada');
        lancamentos.push({...row, id: 'teste-' + (lancamentos.length + 1)});
        return {};
      },
      select() { return this; },
      eq(k, v) { filtros[k] = v; return this; },
      order() { return this; },
      async maybeSingle() { return {data:null}; },
      async limit() {
        if (tabela === 'intimacoes_com_pasta') return {data:[]};
        if (tabela !== 'andamentos_processo' || !filtros.pasta_id || !filtros.empresa_id) throw Error('Consulta inesperada');
        return {data:lancamentos.filter(r => r.pasta_id === filtros.pasta_id && r.empresa_id === filtros.empresa_id)};
      },
    };
  }})};
}, async page => {
  await page.evaluate(() => {
    state.pastas[0].processo = '1111111-11.2099.8.26.0001';
    state.pastas[0].processosVinculados = [
      {tipo:'Recurso', grau:'G2', numero:'2222222-22.2099.8.26.0000'},
      {tipo:'Recurso', grau:'STJ', numero:'3333333-33.2099.3.00.0000'},
      {tipo:'Recurso', grau:'STJ', numero:'4444444-44.2099.3.00.0000'},
    ];
    abrirTeste('A', 'andamentos');
  });
  const secoes = {G1:'#instanciaSection1', G2:'#instanciaSection2', STJ:'#instanciaSTJBody', STF:'#instanciaSTFBody'};
  const numeros = {G1:'1111111-11.2099.8.26.0001', G2:'2222222-22.2099.8.26.0000', STJ:'4444444-44.2099.3.00.0000', STF:''};
  const modal = page.locator('#modalAndamentoManual');
  assert.equal(await page.getByRole('button', {name:'+ Lançar andamento',exact:true}).count(), 4);
  for (const grau of Object.keys(secoes)) {
    const botao = page.locator('.instancia-head [data-andamento-grau="' + grau + '"]');
    await botao.click();
    await modal.waitFor({state:'visible'});
    const destino = modal.getByLabel('Processo de destino');
    assert.equal(await destino.isVisible(), grau === 'STJ');
    if (grau === 'STJ') {
      assert.deepEqual(await destino.locator('option').evaluateAll(opts=>opts.map(o=>o.value)), [
        '', 'STJ|3333333-33.2099.3.00.0000', 'STJ|' + numeros.STJ,
      ]);
      await destino.selectOption('STJ|' + numeros.STJ);
    }
    await modal.locator('#andManualData').fill('2099-12-04');
    await modal.locator('#andManualTipo').selectOption('Decisão');
    await modal.locator('#andManualDesc').fill('Andamento fictício ' + grau);
    await modal.getByRole('button', {name:'Salvar',exact:true}).click();
    await modal.waitFor({state:'hidden'});
  }
  assert.deepEqual(await page.evaluate(()=>lancamentos.map(r=>[r.pasta_id,r.grau,r.numero_processo])), Object.keys(secoes).map(g=>['A',g,numeros[g]]));
  assert.ok(await page.evaluate(() => lancamentos.every(r => r.data_hora === '2099-12-04T00:00:00Z')));
  await page.evaluate(()=>abrirTeste('B','andamentos'));
  await page.waitForFunction(()=>state.andamentosCNJ.length === 0);
  assert.doesNotMatch(await page.locator('#ptab-andamentos').textContent(), /Andamento fictício/);
  await page.evaluate(()=>abrirTeste('A','andamentos'));
  await page.waitForFunction(()=>state.andamentosCNJ.length === 4);
  for (const [grau, secao] of Object.entries(secoes)) {
    assert.match(await page.locator(secao).textContent(), /04\/12\/2099/);
    assert.deepEqual(await page.locator(secao).getByText(/^Andamento fictício /).allTextContents(), ['Andamento fictício ' + grau]);
  }
  await page.evaluate(() => {
    abrirDetalheAndamento(lancamentos[2].id);
  });
  assert.match(await page.locator('#detalheAndInfo').textContent(), /04\/12\/2099/);
  await page.evaluate(() => {
    state.currentAndamento = {...state.currentAndamento, grau:'SUP'};
    editarAndamentoAtual();
  });
  assert.equal(await modal.locator('#andManualData').inputValue(), '2099-12-04');
  assert.equal(await modal.getByLabel('Processo de destino').inputValue(), 'SUP|' + numeros.STJ);
  console.log('Lançamento contextual nas quatro instâncias, seleção entre dois recursos, isolamento e reabertura aprovados.');
}, {carregarAndamentos:true}).catch(e => {console.error(e); process.exitCode = 1;});
