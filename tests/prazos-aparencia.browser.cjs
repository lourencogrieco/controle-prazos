// Testa a apresentação no Chrome com dados fictícios e a rede externa bloqueada.
const assert = require('node:assert/strict');
const path = require('node:path');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.supabase = {createClient: () => ({
    auth: {getSession: async () => ({data: {session: {access_token: 'teste'}}})},
    from: () => {
      const q = {select: () => q, eq: () => q, order: () => q, limit: async () => ({data: []})};
      return q;
    }
  })};
  const hoje = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(new Date());
  const meta = {agenda_last_success: new Date().toISOString(), backup_status: 'ok', backup_last_success: new Date().toISOString()};
  const prazo = {id:'teste', title:'Conferir documentos', client:'Cliente de exemplo', lawyer:'lucca',
    phase:'Pendente', cnj:'0000000-00.2099.0.00.0000', due:hoje, final_due:hoje, sync:'synced'};
  window.fetch = async (url, opts) => {
    const rota = new URL(url, location.href).searchParams.get('path');
    if (opts.method !== 'GET') throw Error('Gravação inesperada');
    if (rota === 'history/teste') return Response.json({history:[]});
    if (rota === 'originals/publicacao') return Response.json({originals:[]});
    if (rota !== 'state') throw Error('Consulta inesperada');
    return Response.json({meta, user:{id:'lucca'}, lawyers:{lucca:'Lucca',co:'Advogada de teste'}, tasks:[prazo,
      {...prazo, id:'segundo', title:'Apresentar manifestação'}, {...prazo, id:'terceiro', phase:'Concluído'}],
      distributions:[{id:'distribuicao', lawyer:'lucca', client:'Cliente de exemplo', filed_on:hoje}],
      filings:[], publications:[{id:'publicacao', active:true, cnj:prazo.cnj, text:'Publicação de exemplo', published:hoje,
        lawyers:['lucca'], recibos:[], communication_count:1}], deadline_decisions:[]});
  };
}, async page => {
  await page.evaluate(() => {
    state.empresaId = '12311f74-21af-4a72-9b60-6a06399e7f87';
    state.meuPerfil.nome = 'Lucca';
    state.pastas.push({id:'pasta-longa',cliente:'Cliente fictício com nome longo para cadastro de prazo',numero:'10/2099-123',
      servico:'Ação ordinária com descrição extensa para verificar as margens do painel', processo:'0000000-00.2099.0.00.0000',status:'ativo'});
    NGPrazos.mount(state.empresaId);
    navegarPara('atividades');
  });
  const painel = page.locator('#ng-prazos-preview');
  await page.waitForFunction(() => document.querySelector('#ngp-open')?.textContent === '2');
  for (const [width,height] of [[1440,900],[1100,820],[768,900],[390,844],[320,690]]) {
    await page.setViewportSize({width,height});
    await page.emulateMedia({colorScheme:width < 600 ? 'dark' : 'light'});
    await painel.locator('[data-view=prazos]').click();
    const lista = painel.locator('#ngp-workspace .list');
    const conferirLargura = async () => {
      const caixa = await lista.boundingBox();
      assert.ok(caixa.width > 0 && caixa.x >= 0 && caixa.x + caixa.width <= width + 1);
      const raiz = await painel.boundingBox();
      assert.ok(Math.abs(raiz.x - caixa.x) < 1);
    };
    await conferirLargura();
    if (width < 600) {
      const semRolagemLateral = await painel.locator('.table-scroll').evaluate(el => el.scrollWidth <= el.clientWidth);
      assert.ok(semRolagemLateral, 'Todas as colunas devem caber na tela pequena');
      assert.equal(await painel.locator('td[data-label="Prazo final"]').first().isVisible(), true);
    }
    assert.equal(await painel.locator('tbody tr').count(), 2);
    assert.equal(await painel.locator('.list').first().evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
    if (process.env.PREVIA_PRAZOS) await page.screenshot({path:path.join(process.env.PREVIA_PRAZOS,'prazos-'+width+'.png')});
    await painel.locator('.ngp-providencia').first().click();
    assert.equal(await painel.locator('#task-form').isVisible(), true);
    await painel.locator('[data-close]').click();
    await painel.locator('[data-view=concluidos]').click();
    assert.equal(await painel.locator('tbody tr').count(), 1);
    await painel.locator('[data-view=iniciais]').click();
    assert.equal(await painel.locator('#ngp-rows [data-open=distribuicao]').isVisible(), true);
    await painel.locator('#add-task').click();
    const form = painel.locator('#manual-task-form');
    await form.locator('[name=client]').fill('Cliente fictício');
    await form.locator('[name=folder_id]').selectOption('pasta-longa');
    assert.equal(await form.locator('[name=cnj]').inputValue(),'0000000-00.2099.0.00.0000');
    await form.locator('[name=contagem]').selectOption('outro');
    await form.locator('[name=co_lawyer]:visible').check();
    const fora = await form.evaluate(el => {
      const card = el.closest('.detail');
      const bounds = card.getBoundingClientRect();
      const margem = parseFloat(getComputedStyle(card).paddingRight);
      const erros = [];
      if (bounds.x < -1 || bounds.right > innerWidth + 1) erros.push('painel');
      for (const c of el.querySelectorAll('input,select,textarea,fieldset,button')) {
        const r = c.getBoundingClientRect();
        if (r.width && (r.right > bounds.right - margem + 1 || r.left < bounds.left + margem - 1))
          erros.push(c.name || c.tagName);
      }
      return erros;
    });
    assert.deepEqual(fora, [], 'Campos fora da margem em ' + width + 'px: ' + fora.join(', '));
    await painel.locator('[data-close]').click();
    await painel.locator('#ngp-week').selectOption('dia');
    assert.equal(await painel.locator('#ngp-day').isVisible(), true);
    await painel.locator('#ngp-week').selectOption('hoje');
    await painel.locator('#ngp-search').fill('documentos');
    assert.equal(await painel.locator('tbody tr').count(), 1);
    await painel.locator('#ngp-search').fill('');
  }
  await page.evaluate(() => NGPrazos.abrirPublicacao('publicacao'));
  assert.equal(await page.locator('dialog[open] .pubtext').innerText(), 'Publicação de exemplo');
  assert.equal(await painel.locator('.ngp-toolbar').isVisible(), false);
  await painel.locator('[data-close]').click();
  await page.waitForSelector('#subtab-prazos .ngp-toolbar');
  console.log('OK: lista, filtros, detalhes, cadastro, distribuições e diálogo de publicação em laboratório.');
}).catch(err => {console.error(err); process.exitCode=1;});
