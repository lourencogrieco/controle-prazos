// ──────────────────────────────────────────────────────────────────────
// DATA — hardcoded (demo data para pipeline)
// ──────────────────────────────────────────────────────────────────────
const oportunidades = [];

const intimacoesData = [];

const andamentosBase = [];

// ──────────────────────────────────────────────────────────────────────
// CARD RENDERERS
// ──────────────────────────────────────────────────────────────────────
function atividadeCard(item) {
  const diff    = item.dataFatal ? daysUntil(item.dataFatal) : 99;
  const urgent  = ['Pendente','Atrasado','Em andamento'].includes(item.status) && (item.prioridade === 'Urgente' || diff <= 1);
  const done    = item.status === 'Concluído' || item.status === 'Concluída';
  const classes = ['req-card', urgent ? 'req-card--urgent' : '', done ? 'req-card--done' : ''].filter(Boolean).join(' ');
  const daysCls = diff < 0 ? 'req-days--vencido' : diff <= 3 ? 'req-days--urgente' : diff <= 10 ? 'req-days--aviso' : 'req-days--ok';

  return `<article class="${classes}" draggable="true" data-id="${escAttr(item.id)}" role="button" tabindex="0" aria-label="Abrir solicitação ${escAttr(item.cliente)}" onclick="if(Date.now()-Number(this.dataset.draggedAt||0)>300)abrirModalNovoPrazo(this.dataset.id)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();abrirModalNovoPrazo(this.dataset.id)}">
    <div class="req-row-top">
      <div class="req-tags-inline">
        <span class="tag tag--area">${escHtml(item.area || 'Prazo')}</span>
        <span class="tag tag--type">${escHtml(item.tipo)}</span>
        ${urgent ? '<span class="tag tag--urgent">Urgente</span>' : ''}
      </div>
      <span class="req-drag-handle" title="Arraste para mover">⠿</span>
    </div>
    <div class="req-row-main">
      <span class="req-client">${escHtml(item.cliente)}</span>
      ${item.processo ? `<span class="req-tipo">${escHtml(item.processo)}</span>` : ''}
    </div>
    ${item.descricao ? `<p class="req-tipo" style="white-space:pre-wrap;overflow-wrap:anywhere">${escHtml(item.descricao.slice(0,140))}${item.descricao.length > 140 ? '…' : ''}</p>` : ''}
    <div class="req-row-foot">
      <span class="req-days ${daysCls}">${item.dataFatal ? formatDate(item.dataFatal) : '—'}</span>
      <div class="req-foot-right">
        ${avatarGroup(item.responsavel)}
      </div>
    </div>
  </article>`;
}

function oportunidadeCard(item) {
  const recusado = item.status === 'Recusado';
  const classes  = ['req-card', recusado ? 'req-card--refused' : ''].filter(Boolean).join(' ');
  const tagClass = item.area === 'Tributário' ? 'tag--area' : 'tag--type';
  return `
    <article class="${classes}">
      <div class="req-body">
        <div class="req-tags">
          <span class="tag ${escAttr(tagClass)}">${escHtml(item.area)}</span>
          ${recusado ? '<span class="tag tag--refused">Recusado</span>' : ''}
        </div>
        <p class="req-number">${escHtml(item.numero)}</p>
        <p class="req-meta"><strong>Lead:</strong> ${escHtml(item.lead)}</p>
        <p class="req-meta"><strong>Tipo:</strong> ${escHtml(item.tipo)}</p>
        <p class="req-meta"><strong>Tese:</strong> ${escHtml(item.tese)}</p>
        ${item.motivoRecusa ? `<p class="req-refusal">Motivo da recusa: ${escHtml(item.motivoRecusa)}</p>` : ''}
        ${!recusado && item.envio ? `<p class="req-date">Enviado ${item.envio}mente em ${formatDate(item.data)}</p>` : ''}
      </div>
      <div class="req-foot">
        <div class="req-avatars">
          ${item.responsavel.split(' ').map(r => `<span class="avatar">${escHtml(r)}</span>`).join('')}
        </div>
        <div class="req-owner">${recusado
          ? `Recusado em ${formatDate(item.data)}<br>por ${escHtml(item.responsavelNome)}`
          : `Enviado em ${formatDate(item.data)}<br>por ${escHtml(item.responsavelNome)}`}</div>
      </div>
    </article>`;
}

// ──────────────────────────────────────────────────────────────────────
// RENDER ATIVIDADES (painel Minhas Atividades — usa state.prazos como fonte viva)
// ──────────────────────────────────────────────────────────────────────
const TAMANHO_HISTORICO_SOLICITACOES = 10;
const paginasEncerradas = {colunaConcluidos: 0, colunaCancelados: 0};
let sessaoSolicitacoes = null;

function recolherHistoricoSolicitacoes() {
  paginasEncerradas.colunaConcluidos = 0;
  paginasEncerradas.colunaCancelados = 0;
}

function prepararFiltroSolicitacoes() {
  const select = document.getElementById('filtroResponsavel');
  const sessao = JSON.stringify([state.empresaId, state.user?.id, state.meuPerfil?.nome]);
  const mesmaSessao = sessao === sessaoSolicitacoes;
  const anterior = mesmaSessao ? select.value : 'meu';
  if (!mesmaSessao) {
    recolherHistoricoSolicitacoes();
    document.getElementById('buscaPainel').value = '';
  }
  sessaoSolicitacoes = sessao;
  const nomes = new Map();
  for (const nome of [...state.usuarios.map(u => u.nome), ...state.prazos.flatMap(responsaveisDaTarefa)]) {
    const chave = normalizarResponsavelTarefa(nome);
    if (chave && !nomes.has(chave)) nomes.set(chave, nome.trim());
  }
  select.innerHTML = '<option value="meu">Minhas solicitações</option><option value="">Todos os usuários</option>' +
    [...nomes.entries()].sort((a,b) => a[1].localeCompare(b[1], 'pt-BR')).map(([chave,nome]) =>
      `<option value="pessoa:${escAttr(chave)}">${escHtml(nome)}</option>`).join('');
  select.value = anterior === '' || anterior === 'meu' || nomes.has(anterior.slice(7)) ? anterior : 'meu';
}

function renderHistoricoSolicitacoes(coluna, itens, vazio) {
  const corpo = document.getElementById(coluna);
  const total = Math.ceil(itens.length / TAMANHO_HISTORICO_SOLICITACOES);
  const pagina = paginasEncerradas[coluna] = Math.min(paginasEncerradas[coluna], total);
  if (!total) {
    corpo.innerHTML = `<div class="empty-state">${vazio}</div>`;
    return;
  }
  const controle = `<button type="button" class="btn-link-sm" data-historico-pagina="${pagina ? 0 : 1}" aria-expanded="${!!pagina}">${pagina ? 'Recolher histórico' : 'Ver histórico'}</button>`;
  if (!pagina) { corpo.innerHTML = controle; return; }
  const inicio = (pagina - 1) * TAMANHO_HISTORICO_SOLICITACOES;
  const ordenados = itens.sort((a,b) => (b.concluidoEm || b.dataFatal || '').localeCompare(a.concluidoEm || a.dataFatal || '') || String(a.id).localeCompare(String(b.id)));
  corpo.innerHTML = controle + ordenados.slice(inicio, inicio + TAMANHO_HISTORICO_SOLICITACOES).map(atividadeCard).join('') +
    (total <= 1 ? '' : `<div class="sol-historico-paginacao">
      <button type="button" class="btn-link-sm" data-historico-pagina="${pagina - 1}" ${pagina === 1 ? 'disabled' : ''}>Anterior</button>
      <span>Página ${pagina} de ${total}</span>
      <button type="button" class="btn-link-sm" data-historico-pagina="${pagina + 1}" ${pagina === total ? 'disabled' : ''}>Próxima</button>
    </div>`);
}

function filteredAtividades() {
  const busca = normalizarResponsavelTarefa(document.getElementById('buscaPainel').value);
  const filtro = document.getElementById('filtroResponsavel').value;
  const alvo = filtro === 'meu' ? normalizarResponsavelTarefa(state.meuPerfil?.nome) : filtro.slice(7);
  // Converte prazos do DB para formato de atividade para o kanban
  const lista = state.prazos.map(p => ({
    id:          p.id,
    cliente:     p.cliente,
    processo:    p.pastaNr,
    numeroCNJ:   p.processo,
    concluidoEm: p.concluidoEm,
    tipo:        p.tipoPrazo,
    area:        'Prazo',
    dataFatal:   p.prazoFatal,
    responsavel: p.responsavel,
    status:      p.status,
    descricao:   p.descricao,
    solicitante: null,
    prioridade:  daysUntil(p.prazoFatal) <= 3 ? 'Urgente' : 'Normal',
  }));
  return lista.filter(item => {
    const match = !busca || [item.cliente, item.processo, item.numeroCNJ, item.tipo, item.descricao]
      .some(campo => normalizarResponsavelTarefa(campo).includes(busca));
    const respMatch = filtro === '' || (!!alvo && responsaveisDaTarefa(item).some(n => normalizarResponsavelTarefa(n) === alvo));
    return match && respMatch;
  });
}

function renderAtividades(reabrir = false) {
  if (reabrir === true) sessaoSolicitacoes = null;
  prepararFiltroSolicitacoes();
  const lista      = filteredAtividades();
  const pendentes  = lista.filter(i => i.status === 'Pendente' || i.status === 'Atrasado');
  const andamento  = lista.filter(i => i.status === 'Em andamento');
  const concluidos = lista.filter(i => i.status === 'Concluído' || i.status === 'Concluída');
  const cancelados = lista.filter(i => i.status === 'Cancelado');
  const empty = label => `<div class="empty-state">${label}</div>`;

  document.getElementById('colunaPendentes').innerHTML  = pendentes.length  ? pendentes.map(atividadeCard).join('')  : empty('Nenhuma nova solicitação.');
  document.getElementById('colunaAndamento').innerHTML  = andamento.length  ? andamento.map(atividadeCard).join('')  : empty('Nenhuma atividade em andamento.');
  renderHistoricoSolicitacoes('colunaConcluidos', concluidos, 'Nenhuma solicitação concluída.');
  renderHistoricoSolicitacoes('colunaCancelados', cancelados, 'Nenhuma solicitação cancelada.');

  document.getElementById('countNovas').textContent      = pendentes.length;
  document.getElementById('countAndamento').textContent  = andamento.length;
  document.getElementById('countConcluidos').textContent = concluidos.length;
  document.getElementById('countCancelados').textContent = cancelados.length;

  initKanbanDrag();

  // Touch drag — registrado uma vez, guard interno evita duplicata
  registerTouchKanban('#subtab-todas', {
    colunaPendentes:  'pendente',
    colunaAndamento:  'em_andamento',
    colunaConcluidos: 'concluido',
    colunaCancelados: 'cancelado',
  }, async (id, novoStatus) => {
    const { error } = await db.from('prazos_lhub')
      .update({ status: novoStatus })
      .eq('id', id)
      .eq('empresa_id', state.empresaId);
    if (error) { toast('Erro ao mover: ' + error.message, 'error'); return; }
    await carregarDados();
  });

  const total    = lista.length || 1;
  const abertas = [...pendentes, ...andamento];
  const urgentes = abertas.filter(i => i.prioridade === 'Urgente' || daysUntil(i.dataFatal) <= 1).length;
  const pct      = Math.round((concluidos.length / total) * 100);

  document.getElementById('metricPendentes').textContent  = String(abertas.length).padStart(2, '0');
  document.getElementById('metricUrgentes').textContent   = String(urgentes).padStart(2, '0');
  document.getElementById('metricConcluidos').textContent = String(concluidos.length).padStart(2, '0');
  document.getElementById('progressBar').style.width      = `${pct}%`;
  document.getElementById('progressLabel').textContent    = `${pct}% completo`;

  if (typeof updateMobileKanbanCounts === 'function') updateMobileKanbanCounts();
  renderTabela(abertas);
}

function renderTabela(lista) {
  document.getElementById('tabelaPrazos').innerHTML = lista.map(item => `
    <tr>
      <td><a href="#" class="table-link">${escHtml(item.processo || '—')}</a></td>
      <td>${escHtml(item.cliente)}</td>
      <td>${escHtml(item.tipo)}</td>
      <td>${item.dataFatal ? formatDate(item.dataFatal) : '—'}</td>
      <td>${escHtml(item.responsavel)}</td>
      <td><span class="status-pill ${statusClass(item.status)}">${escHtml(item.status)}</span></td>
    </tr>`).join('');
}

// ──────────────────────────────────────────────────────────────────────
// RENDER PIPELINE
// ──────────────────────────────────────────────────────────────────────
function filteredOportunidades() {
  const busca = (document.getElementById('buscaPipeline')?.value ?? '').toLowerCase();
  if (!busca) return oportunidades;
  return oportunidades.filter(item =>
    item.lead.toLowerCase().includes(busca) ||
    item.numero.toLowerCase().includes(busca) ||
    item.area.toLowerCase().includes(busca)
  );
}

// renderPipeline movido para prospeccao.js

// ──────────────────────────────────────────────────────────────────────
// KANBAN DRAG-AND-DROP
// ──────────────────────────────────────────────────────────────────────
function initKanbanDrag() {
  let dragId = null;

  document.querySelectorAll('#subtab-todas .req-card[data-id]').forEach(card => {
    card.addEventListener('dragstart', e => {
      dragId = card.dataset.id;
      setTimeout(() => card.classList.add('is-dragging'), 0);
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => { card.classList.remove('is-dragging'); card.dataset.draggedAt = String(Date.now()); });
  });

  const statusMap = {
    colunaPendentes:  'pendente',
    colunaAndamento:  'em_andamento',
    colunaConcluidos: 'concluido',
    colunaCancelados: 'cancelado',
  };

  document.querySelectorAll('#subtab-todas .board-col-body').forEach(col => {
    col.ondragover = e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      col.classList.add('drag-over');
    };
    col.ondragleave = e => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    };
    col.ondrop = async e => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const novoStatus = statusMap[col.id];
      if (!dragId || !novoStatus) return;
      const id = dragId;
      dragId = null;
      const { error } = await db.from('prazos_lhub')
        .update({ status: novoStatus })
        .eq('id', id)
        .eq('empresa_id', state.empresaId);
      if (error) { toast('Erro ao mover: ' + error.message, 'error'); return; }
      await carregarDados();
    };
  });
}

// ──────────────────────────────────────────────────────────────────────
// SEARCH & FILTER LISTENERS
// ──────────────────────────────────────────────────────────────────────
function refiltrarSolicitacoes() {
  recolherHistoricoSolicitacoes();
  renderAtividades();
}
document.getElementById('buscaPainel')?.addEventListener('input', refiltrarSolicitacoes);
document.getElementById('filtroResponsavel')?.addEventListener('change', refiltrarSolicitacoes);
document.getElementById('subtab-todas')?.addEventListener('click', e => {
  const btn = e.target.closest('button[data-historico-pagina]');
  if (!btn || btn.disabled) return;
  const coluna = btn.closest('.board-col-body');
  if (!coluna || !Object.hasOwn(paginasEncerradas, coluna.id)) return;
  paginasEncerradas[coluna.id] = Number(btn.dataset.historicoPagina);
  renderAtividades();
  coluna.querySelector('button[data-historico-pagina]')?.focus();
});
// buscaPipeline listener moved to prospeccao.js
