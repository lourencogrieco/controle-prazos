// Carrega o HTML e os módulos reais com os serviços simulados pelo próprio teste.
const fs = require('node:fs');
const {chromium} = require('playwright');

module.exports = async function testarPasta(prepararBanco, roteiro, { carregarAndamentos = false } = {}) {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    const erros = [];
    page.on('pageerror', e => erros.push(e.message));
    const html = fs.readFileSync('index.html', 'utf8');
    await page.route('**/*', r => {
      const url = new URL(r.request().url());
      if (url.href === 'https://legalhub.test/') return r.fulfill({contentType:'text/html',
        body:html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')});
      if (url.origin === 'https://legalhub.test' && ['/style.css','/ng-prazos.css'].includes(url.pathname))
        return r.fulfill({path:url.pathname.slice(1),contentType:'text/css'});
      return r.abort();
    });
    await page.goto('https://legalhub.test/');
    await page.evaluate(prepararBanco);
    for (const [,file] of html.matchAll(/<script src="(js\/[^"?]+)/g))
      if (file !== 'js/bootstrap.js') await page.addScriptTag({path:file});
    await page.evaluate(carregarAndamentos => {
      Object.assign(state,{empresaId:'teste',user:{id:'autor'},meuPerfil:{nome:'Ana Exemplo',perfil:'advogado'},
        usuarios:[{nome:'Ana Exemplo'},{nome:'Rui Exemplo'}],
        pastas:['A','B'].map(id => ({id,numero:'10/2099-1',cliente:'Cliente de teste',status:'ativo'}))});
      window.abrirTeste = (id, aba) => {
        navegarPara('pastas'); abrirPasta('',id); document.querySelector('[data-ptab="'+aba+'"]').click();
      };
      if (!carregarAndamentos) carregarAndamentosCNJ = () => renderAndamentosNasInstancias([]);
      logAuditoria = () => {};
      renderDashboard = () => {};
      esconderLogin();
    }, carregarAndamentos);
    await roteiro(page);
    require('node:assert/strict').deepEqual(erros,[]);
  } finally { await browser.close(); }
};
