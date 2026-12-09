// Usa a tela publicada pelo repositório, duas pastas fictícias e nenhuma conexão externa.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    const erros = [], acessos = [];
    page.on('pageerror', e => erros.push(e.message));
    const html = fs.readFileSync('index.html', 'utf8');
    await page.route('**/*', r => {
      if (r.request().url() === 'https://legalhub.test/') {
        return r.fulfill({contentType:'text/html', body:html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')});
      }
      acessos.push(r.request().method() + ' ' + r.request().url());
      return r.abort();
    });
    await page.goto('https://legalhub.test/');
    await page.evaluate(() => {
      window.supabase = {createClient:() => ({from(){throw Error('Consulta externa inesperada');}})};
    });
    for (const [, arquivo] of html.matchAll(/<script src="(js\/[^"?]+)/g)) {
      if (arquivo !== 'js/bootstrap.js') await page.addScriptTag({path:arquivo});
    }
    await page.evaluate(() => {
      Object.assign(state, {empresaId:'teste', user:{id:'u'}, meuPerfil:{perfil:'advogado', nome:'Pessoa de teste'},
        pastas:['A','B'].map(id => ({id,numero:'10/2099-1', cliente:'Cliente fictício',status:'ativo'})),
        usuarios:[], intimacoes:[{id:'aviso',pastaId:'A'}],
        prazos:[
          {id:'espelho',pastaId:'A',status:'Pendente',tipoPrazo:'Antigo'},
          {id:'ato',pastaId:'A',status:'Atrasado',tipoPrazo:'Memória',responsavel:'Lucca Blois; Ana Fictícia',prazoFatal:'2099-02-10'},
          {id:'historico',intimacaoId:'aviso',status:'Concluído',tipoPrazo:'Parecer',descricao:'Cópia assinada',responsavel:'Lucca Fictício'},
          {id:'fora',pastaId:'B',intimacaoId:'aviso',status:'Pendente',tipoPrazo:'Exclusivo da pasta B',responsavel:'Outra Pessoa'}
        ]});
      window.integradosTeste = [{id:'integrado',source_id:'native:espelho',folder_id:'A',phase:'Em elaboração',
        title:'Petição',observations:'Análise técnica',responsibleIds:['lucca','jeronimo'],final_due:'2099-02-10'},
        {id:'externo',folder_id:'B',phase:'Pendente',title:'Outro processo',lawyer:'jeronimo'}];
      NGPrazos.getDashboard = () => ({tasks:integradosTeste,lawyers:{lucca:'Lucca',jeronimo:'Jerônimo'}});
      carregarAndamentosCNJ = () => {};
      window.abrirTeste = id => {
        navegarPara('pastas'); abrirPasta('',id); document.querySelector('[data-ptab=solicitacoes]').click();
      };
      window.dadosIniciais = JSON.stringify([state.prazos, integradosTeste]);
      abrirTeste('A');
    });
    const ids = async () => page.locator('#ptab-solicitacoes .req-card').evaluateAll(cards => cards.map(c=>c.dataset.id));
    const contar = async esperado => {
      assert.deepEqual(await ids(), esperado);
      const colunas = await page.locator('#ptab-solicitacoes .board-col').evaluateAll(cols =>
        cols.map(c=>[Number(c.querySelector('.col-count').textContent),c.querySelectorAll('.req-card').length]));
      for (const [contador,total] of colunas) assert.equal(contador,total);
    };
    await contar(['ato','integrado','historico']);
    assert.doesNotMatch(await page.locator('#solResponsavel').textContent(),/Outra Pessoa/);
    await page.locator('#solBusca').fill('analise tecnica'); await contar(['integrado']);
    await page.locator('#solBusca').fill('copia'); await contar(['historico']);
    await page.locator('#solBusca').fill('');
    await page.selectOption('#solResponsavel','lucca'); await contar(['ato','integrado']);
    await page.selectOption('#solResponsavel','jeronimo'); await contar(['integrado']);
    await page.locator('#solFiltrar').click();
    await page.selectOption('#solSituacao','Em elaboração');
    await page.locator('#solDe').fill('2099-02-10');
    await page.locator('#solAte').fill('2099-02-10');
    await page.evaluate(()=>renderSolicitacoesNaPasta()); await contar(['integrado']);
    await page.locator('#solAte').fill('2099-02-09'); await contar([]);
    assert.equal(await page.locator('#solErroPeriodo').isVisible(),true);
    await page.locator('#solLimpar').click(); await contar(['ato','integrado','historico']);
    await page.locator('#solAte').fill('2099-02-10'); await contar(['ato','integrado']);
    await page.selectOption('#solResponsavel','jeronimo');
    await page.evaluate(()=>abrirTeste('B')); await contar(['fora','externo']);
    assert.equal(await page.locator('#solResponsavel').inputValue(),'');
    assert.equal(await page.locator('#solFiltros').isHidden(),true);
    await page.locator('#solBusca').fill('peticao'); await contar([]);
    await page.evaluate(()=>abrirTeste('A')); await contar(['ato','integrado','historico']);
    await page.evaluate(()=>{navegarParaPrazo=id=>{window.destino=id;};});
    await page.locator('[data-id=integrado] [data-abrir-prazo]').click();
    assert.equal(await page.evaluate(()=>window.destino),'integrado');
    assert.equal(await page.evaluate(()=>JSON.stringify([state.prazos,integradosTeste])===dadosIniciais),true);
    assert.deepEqual(erros,[]);
    assert.equal(acessos.filter(url=>!url.startsWith('GET ')).length,0);
    console.log('Busca, filtros combinados, corresponsáveis, contagens, espelho, navegação e isolamento entre duas pastas aprovados.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
