function mostrarAbaAtividades(aba, renderizar) {
  const painel = document.getElementById('subtab-' + aba);
  if (!painel) return;
  document.querySelectorAll('.subtab[data-subtab]').forEach(btn => {
    if (btn.dataset.subtab === aba) btn.classList.add('is-active');
    else btn.classList.remove('is-active');
  });
  document.querySelectorAll('.subtab-panel').forEach(p => p.classList.add('hidden'));
  painel.classList.remove('hidden');
  if (renderizar) renderizar();
  else if (aba === 'prazos') window.NGPrazos?.showToday();
  else if (aba === 'tarefas') renderTarefasAba();
  else if (aba === 'intimacoes') {
    const advogado = document.getElementById('filtroDestinatarioIntimacoes');
    if (advogado) advogado.value = 'meu';
    renderIntimacoesAba();
  }
  if (aba === 'tarefas') initMobileKanbanNav();
}

document.querySelectorAll('.subtab[data-subtab]').forEach(btn => {
  btn.addEventListener('click', () => navegarPara('atividades', {aba: btn.dataset.subtab}));
});

function navegarPara(view, contexto = null) {
  const el = document.getElementById('view-' + view);
  if (!el || !podeAcessar(view)) return false;
  window.historicoHub?.antes();
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  document.querySelector(`.nav-tab[data-view="${view}"]`)?.classList.add('active');
  document.querySelectorAll('.view').forEach(v => v.classList.remove('is-active'));
  el.classList.add('is-active');
  if (view === 'atividades') mostrarAbaAtividades(contexto?.aba || 'prazos', contexto?.renderizar);
  if (view === 'pastas') mostrarListaDePastas();
  if (view === 'configuracoes') renderConfiguracoes();
  if (view === 'pipeline') { renderPipeline(); initMobileKanbanNav(); }
  if (view === 'agenda') {
    periodoSemanaAgenda = contexto;
    renderCalendario();
  }
  return true;
}

document.querySelectorAll('.nav-tab[data-view]').forEach(btn => {
  btn.addEventListener('click', () => navegarPara(btn.dataset.view));
});

function abrirMenuSolicitacao(pastaId = '') {
  const modal = document.getElementById('modalSolicitacaoTipo');
  modal.dataset.pastaId = pastaId;
  modal.classList.add('open');
}

function fecharMenuSolicitacao() {
  const modal = document.getElementById('modalSolicitacaoTipo');
  modal.classList.remove('open');
  delete modal.dataset.pastaId;
}

function escolherSolicitacao(tipo) {
  const pastaId = document.getElementById('modalSolicitacaoTipo').dataset.pastaId;
  fecharMenuSolicitacao();
  if (tipo === 'prazo') {
    if (pastaId) abrirModalNovoPrazoNaPasta(pastaId);
    else navegarPara('atividades', {aba: 'prazos', renderizar: () => window.NGPrazos.novoPrazo()});
  } else if (tipo === 'tarefa') {
    if (pastaId) abrirModalNovaTarefaNaPasta(pastaId);
    else abrirModalNovaTarefa(null);
  } else if (tipo === 'evento') abrirModalEvento(null);
}

function updateClock() {
  const t = currentTime();
  document.querySelectorAll('.dash-time').forEach(el => {
    el.textContent = `Atualizado às ${t}`;
  });
}
setInterval(updateClock, 1000);
updateClock();
