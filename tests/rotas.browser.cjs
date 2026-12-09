// Execute na raiz do repositório com Playwright e Chrome instalados.
// O navegador recebe o HTML local. Os serviços e registros são simulados em memória.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

async function verificarRotas() {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    const page = await browser.newPage();
    const erros = [];
    page.on('pageerror', error => erros.push(error.message));
    const html = fs.readFileSync('index.html', 'utf8');
    const scripts = Array.from(html.matchAll(/<script src="(js\/[^"?]+)[^"]*"><\/script>/g), item => item[1]);
    const pagina = 'https://legalhub.test/';
    await page.route('**/*', route => route.request().url() === pagina
      ? route.fulfill({contentType: 'text/html', body: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')})
      : route.abort());
    await page.goto(pagina);
    await page.evaluate(() => {
      window.supabase = {createClient: () => ({auth: {getSession: async () => ({data: {session: {access_token: 'teste'}}})}})};
      window.gravacoes = [];
      window.fetch = async (url, opcoes) => {
        const caminho = new URL(url, location.href).searchParams.get('path');
        if (opcoes.method === 'GET' && caminho === 'state') {
          return Response.json({user: {id: 'lucca', perfil: 'advogado'}, lawyers: {lucca: 'Lucca', jeronimo: 'Jerônimo'},
            tasks: [], distributions: [], meta: {}, publications: [], deadline_decisions: []});
        }
        if (opcoes.method !== 'POST' || caminho !== 'tasks/manual') throw Error('Rota inesperada: ' + caminho);
        gravacoes.push({caminho, dados: JSON.parse(opcoes.body)});
        return Response.json({id: 'prazo-simulado'});
      };
    });
    for (const script of scripts.filter(file => file !== 'js/bootstrap.js')) await page.addScriptTag({path: script});
    await page.evaluate(() => {
      Object.assign(state, {
        empresaId: '12311f74-21af-4a72-9b60-6a06399e7f87', meuPerfil: {nome: 'Lucca', perfil: 'advogado'},
        user: {id: 'usuario-teste'}, usuarios: [{nome: 'Lucca'}], currentPastaId: 'pasta-b',
        pastas: ['a','b'].map(letra => ({id: 'pasta-' + letra, numero: '1/2026-1', cliente: 'Cliente teste',
          processo: 'PAD ' + letra + '/2026', status: 'ativo'}))
      });
      prepararOutlookEvento = () => {};
      NGPrazos.mount(state.empresaId);
    });
    await page.waitForFunction(() => NGPrazos.getDashboard().loaded);
    const limites = await page.evaluate(() => {
      const clicar = seletor => document.querySelector(seletor).click();
      let visitas = 0;
      const mostrarHoje = NGPrazos.showToday;
      NGPrazos.showToday = function (...args) { visitas++; return mostrarHoje.apply(this, args); };
      clicar('.subtab[data-subtab=tarefas]');
      clicar('.nav-tab[data-view=atividades]');
      agendaEventos.push({id: 'evento-antigo', titulo: 'Evento anterior', data: '2026-12-09', responsavel: 'Lucca'});
      abrirModalEvento('evento-antigo');
      clicar('#modalCancelar');
      clicar('#view-atividades [onclick*="abrirMenu"]');
      escolherSolicitacao('evento');
      const eventoNovo = [document.querySelector('#evId').value, document.querySelector('#evTitulo').value];
      clicar('#modalCancelar');
      clicar('#ptab-solicitacoes [onclick*="abrirMenu"]');
      escolherSolicitacao('tarefa');
      const tarefa = document.querySelector('#tarefaPastaSelect').value;
      fecharModalNovaTarefa();
      clicar('#ptab-solicitacoes [onclick*="abrirMenu"]');
      escolherSolicitacao('prazo');
      const daSolicitacao = document.querySelector('#manual-task-form [name=folder_id]').value;
      clicar('#view-atividades [onclick*="abrirMenu"]');
      escolherSolicitacao('prazo');
      const semPasta = document.querySelector('#manual-task-form [name=folder_id]').value;
      const bloqueado = !navegarPara('financeiro') && document.getElementById('view-atividades').classList.contains('is-active');
      const fonteOriginal = NGPrazos.fonteIntimacoes;
      const avisoOriginal = NGPrazos.avisoIntimacoes;
      NGPrazos.fonteIntimacoes = () => ({});
      NGPrazos.avisoIntimacoes = () => '';
      criarPrazoDaIntimacao({publicacaoVps: 'publicacao-indisponivel'});
      const falha = document.querySelector('.toast--error:last-of-type')?.textContent || '';
      NGPrazos.fonteIntimacoes = fonteOriginal;
      NGPrazos.avisoIntimacoes = avisoOriginal;
      clicar('#ptab-prazos [onclick*="abrirModalNovoPrazo"]');
      const form = document.querySelector('#manual-task-form');
      form.elements.title.value = 'Teste isolado';
      form.elements.due.value = '2026-12-10';
      form.elements.final_due.value = '2026-12-15';
      form.requestSubmit();
      form.requestSubmit();
      return {visitas, eventoNovo, tarefa, daSolicitacao, semPasta, bloqueado, falha};
    });
    assert.equal(limites.visitas, 1);
    assert.deepEqual(limites.eventoNovo, ['', '']);
    assert.equal(limites.tarefa, 'pasta-b');
    assert.equal(limites.daSolicitacao, 'pasta-b');
    assert.equal(limites.semPasta, '');
    assert.equal(limites.bloqueado, true);
    assert.match(limites.falha, /Publicação indisponível/);
    await page.waitForFunction(() => gravacoes.length > 0);
    const gravacoes = await page.evaluate(() => window.gravacoes);
    assert.equal(gravacoes.length, 1);
    const [{caminho, dados}] = gravacoes;
    assert.equal(caminho, 'tasks/manual');
    assert.equal(dados.cnj, 'PAD b/2026');
    assert.equal(dados.folder_id, 'pasta-b');
    assert.equal(dados.due, '2026-12-10');
    assert.equal(dados.final_due, '2026-12-15');
    assert.ok(dados.request_id);
    const modaisAbertos = await page.evaluate(() => {
      abrirModalEvento('removido');
      abrirModalNovoPrazo('removido');
      abrirModalNovaTarefa('removido');
      state.meuPerfil.perfil = 'socio_fundador';
      abrirModalOportunidade('removido');
      abrirModalCobranca('removido');
      abrirModalContaPagar('removido');
      abrirModalDespesa('removido');
      abrirModalModeloDocumento('removido');
      return ['modalEvento', 'modalNovoPrazo', 'modalNovaTarefa', 'modalOportunidade', 'modalCobranca',
        'modalContaPagar', 'modalDespesa', 'modalModeloDocumento'].filter(id =>
        document.getElementById(id).classList.contains('open'));
    });
    assert.deepEqual(modaisAbertos, [], 'Editar um registro indisponível abriu um cadastro.');
    assert.deepEqual(erros, []);
    console.log('Rotas de tarefas, prazos, eventos e intimações verificadas. Duplo envio gerou uma única operação simulada.');
  } finally {
    await browser.close();
  }
}

verificarRotas().catch(error => {console.error(error); process.exitCode = 1;});
