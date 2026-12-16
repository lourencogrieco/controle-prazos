// O navegador guarda apenas uma referência opaca. Busca, filtros e pasta
// permanecem em memória nesta aba e não aparecem no endereço ou no histórico.
window.historicoHub = (() => {
  const entradas = new Map();
  let atual, sessao, agendado = false, restaurando = false;
  const identidade = () => state.user?.id && state.empresaId
    ? JSON.stringify([state.user.id,state.empresaId]) : '';
  const campos = {
    pastas: ['buscaPasta','filtroClassificacaoPasta','filtroSituacaoPasta','pastaLinhasPorPagina'],
    intimacoes: ['buscaIntimacoes','filtroIntimacoesStatus','filtroIntimacoesVinculo',
      'filtroIntimacoesDe','filtroIntimacoesAte','filtroDestinatarioIntimacoes'],
    tarefas: ['buscaTarefas','filtroTarefasTipo','filtroTarefasStatus','filtroTarefasResponsavel'],
    cobrancas: ['filtroFinCobMes'],
    contaspagar: ['filtroFinContMes'],
    agenda: ['agendaBusca']
  };

  function capturar() {
    const view = document.querySelector('.view.is-active')?.id.slice(5);
    const r = {view};
    if (view === 'pastas') {
      r.pasta = state.currentPastaId || null;
      if (r.pasta) r.aba = document.querySelector('.pasta-tab.is-active')?.dataset.ptab;
      r.pagina = pastaPagAtual;
    } else if (view === 'atividades') {
      r.aba = document.querySelector('.subtab.is-active[data-subtab]')?.dataset.subtab;
      if (r.aba === 'intimacoes') r.pagina = paginaDaCaixa;
      if (r.aba === 'prazos') r.prazos = window.NGPrazos?.posicao?.();
    } else if (view === 'agenda') {
      r.agenda = {calAno,calMes,calDataSelecionada,agendaFiltro,periodoSemanaAgenda};
    } else if (view === 'financeiro') {
      r.aba = document.querySelector('[data-fin-tab].is-active')?.dataset.finTab;
    }
    r.filtros = (campos[view] || campos[r.aba] || []).map(id => [id,document.getElementById(id).value]);
    return r;
  }

  function gravar(rota, substituir) {
    const chave = crypto.randomUUID();
    if (substituir) history.replaceState({legalHub:chave}, '');
    else history.pushState({legalHub:chave}, '');
    atual = chave;
    entradas.set(chave,rota);
    if (entradas.size > 150) entradas.delete(entradas.keys().next().value);
  }

  function limpar() {
    entradas.clear();
    sessao = atual = null;
  }

  function antes() {
    if (restaurando || agendado || !identidade()) return;
    if (sessao !== identidade()) {
      limpar();
      sessao = identidade();
      gravar(capturar(),true);
    } else entradas.set(atual,capturar());
    // Abrir uma pasta a partir de uma intimação é uma única navegação.
    agendado = true;
    queueMicrotask(() => {
      agendado = false;
      if (!sessao || sessao !== identidade()) return;
      const r = capturar(), anterior = entradas.get(atual);
      if (anterior?.view === r.view && anterior.aba === r.aba && anterior.pasta === r.pasta &&
          anterior.prazos?.view === r.prazos?.view) return;
      gravar(r,false);
    });
  }

  function restaurar(r) {
    if (!r || !podeAcessar(r.view)) return navegarPara('painel');
    let mudou = false;
    for (const [id,valor] of r.filtros) {
      const campo = document.getElementById(id);
      if (campo.value !== valor) { campo.value = valor; mudou = true; }
    }
    if (r.view === 'atividades') {
      return navegarPara(r.view,{aba:r.aba,renderizar() {
        if (r.aba === 'intimacoes') {
          renderIntimacoesAba();
          if (paginaDaCaixa !== r.pagina) { paginaDaCaixa = r.pagina; renderIntimacoesAba(); }
        } else if (r.aba === 'tarefas') renderTarefasAba();
        else if (r.prazos) window.NGPrazos.restaurarPosicao(r.prazos);
      }});
    }
    if (r.view === 'agenda') {
      ({calAno,calMes,calDataSelecionada} = r.agenda);
      aplicarEscopoAgenda(r.agenda.agendaFiltro);
      return navegarPara(r.view,r.agenda.periodoSemanaAgenda);
    }
    if (!navegarPara(r.view)) return;
    if (r.view === 'financeiro' && r.aba) finMudarAba(r.aba, null);
    if (r.view !== 'pastas') return;
    if (mudou || pastaPagAtual !== r.pagina) {
      pastaPagAtual = r.pagina;
      pastaLinhas = Number(document.getElementById('pastaLinhasPorPagina').value);
      renderPastaList();
    }
    if (r.pasta) {
      abrirPasta('',r.pasta);
      if (state.currentPastaId === r.pasta && r.aba !== 'andamentos')
        document.querySelectorAll('.pasta-tab[data-ptab]').forEach(b => {
          if (b.dataset.ptab === r.aba) b.click();
        });
    }
  }

  window.addEventListener('popstate',e => {
    if (!sessao || sessao !== identidade()) return;
    entradas.set(atual,capturar());
    atual = e.state?.legalHub;
    restaurando = true;
    try {
      restaurar(entradas.get(atual));
      if (!entradas.has(atual)) gravar(capturar(),true);
    } finally { restaurando = false; }
  });
  return {antes,limpar};
})();
