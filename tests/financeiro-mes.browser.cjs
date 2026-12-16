const assert = require('node:assert/strict');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.supabase={createClient:()=>({from(){throw Error('Acesso a dados reais não permitido');}})};
}, async page=>{
  page.setDefaultTimeout(3200);
  await page.clock.setFixedTime(new Date(2030,11,30,12));
  await page.evaluate(()=>{
    state.meuPerfil.perfil='socio_fundador';
    const registros=['2030-12-31','2031-01-02'].map((vencimento,i)=>({
      id:'teste'+i,descricao:'Exemplo '+i,vencimento,valor:50+i,status:'pendente'
    }));
    state.cobrancas=registros;state.contasPagar=registros;
  });
  await page.click('.nav-tab[data-view=financeiro]');
  for (const [aba,prefixo] of [['cobrancas','Cob'],['contaspagar','Cont']]){
    const campo='#filtroFin'+prefixo+'Mes', linhas='#fin'+prefixo+'Body tr';
    await page.click('[data-fin-tab='+aba+']');
    assert.equal(await page.inputValue(campo),'2030-12');
    assert.equal(await page.locator(linhas).count(),1);
    assert.match(await page.innerText(linhas),/31\/12\/2030/);
    await page.fill(campo,'2031-01');
    await page.evaluate(()=>renderFinanceiro());
    assert.match(await page.innerText(linhas),/02\/01\/2031/);
    await page.click('[data-fin-tab=visaogeral]');
    await page.goBack();
    await page.waitForSelector(campo);
    assert.equal(await page.inputValue(campo),'2031-01');
    await page.fill(campo,'');
    assert.equal(await page.locator(linhas).count(),2);
    await page.click('[data-fin-tab=visaogeral]');
    await page.click('#fin-panel-visaogeral [data-mes="2031-01"][onclick*="'+aba+'"]');
    assert.equal(await page.inputValue(campo),'2031-01');
    await page.click('[data-fin-tab='+aba+']');
    assert.equal(await page.inputValue(campo),'2030-12');
  }
  console.log('OK: mês local, filtros, totais, históricos e atalhos de janeiro.');
}).catch(e=>{console.error(e);process.exitCode=1;});
