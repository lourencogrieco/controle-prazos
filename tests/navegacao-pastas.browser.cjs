const assert = require('node:assert/strict');
const testarPasta = require('./pasta-laboratorio.cjs');

testarPasta(() => {
  window.supabase = {createClient: () => ({})};
}, async page => {
  const pastas = page.locator('.nav-tab[data-view="pastas"]');
  const lista = page.locator('#pastas-list');
  const detalhe = page.locator('#pastas-detail');
  const conferirLista = async () => {
    assert.equal(await lista.isVisible(), true);
    assert.equal(await detalhe.isVisible(), false);
    assert.equal(await page.evaluate(() => state.currentPastaId), null);
  };

  await page.evaluate(() => abrirTeste('A', 'andamentos'));
  assert.equal(await detalhe.isVisible(), true);
  await pastas.click();
  await conferirLista();

  await page.evaluate(() => abrirTeste('B', 'tarefas'));
  await page.locator('.nav-tab[data-view="painel"]').click();
  await pastas.click();
  await conferirLista();

  await page.evaluate(() => { navegarPara('pastas'); abrirPasta('', 'A'); });
  assert.equal(await detalhe.isVisible(), true);
  assert.equal(await page.evaluate(() => state.currentPastaId), 'A');
  await page.locator('#btnVoltarPastas').click();
  await conferirLista();
}).catch(error => { console.error(error); process.exitCode = 1; });
