// ──────────────────────────────────────────────────────────────────────
// CRUD — TAREFAS (modal completo)
// ──────────────────────────────────────────────────────────────────────
function popularSelectResponsaveisTarefa(valorAtual) {
  popularRespPicker('tarefaRespPicker', valorAtual, state.usuarios);
}

function abrirModalNovaTarefa(id) {
  const t = id ? state.tarefas.find(x => x.id === id) : null;
  if (id && !t) return toast('Tarefa indisponível. Atualize a lista.', 'error');
  document.getElementById('tarefaIntimacaoId').value = t?.intimacaoId || '';
  document.getElementById('tarefaId').dataset.novoId = id || uid();
  document.querySelector('#modalNovaTarefa .modal-head h3').textContent = t ? 'Editar Tarefa' : 'Nova Tarefa';
  document.getElementById('tarefaId').value          = t?.id || '';
  document.getElementById('tTitulo').value           = t?.titulo || '';
  document.getElementById('tTipo').value             = t?.tipo || 'Outro';
  document.getElementById('tPrioridade').value       = t?.prioridade?.toLowerCase() || 'normal';
  document.getElementById('tPrazo').value            = t?.dataLimite || '';
  document.getElementById('tDescricao').value        = t?.descricao || '';
  const statusRaw = t?.status || 'Pendente';
  document.getElementById('tStatus').value =
    statusRaw === 'Concluída'    ? 'concluida'   :
    statusRaw === 'Em andamento' ? 'em_andamento' : 'pendente';
  document.getElementById('tarefaStatusField').style.display = t ? '' : 'none';
  popularSelectsPastas();
  document.getElementById('tarefaPastaSelect').value = t?.pastaId || '';
  popularSelectResponsaveisTarefa(t?.responsavel || '');
  document.getElementById('modalNovaTarefa').classList.add('open');
}

function fecharModalNovaTarefa() {
  document.getElementById('modalNovaTarefa').classList.remove('open');
  document.getElementById('novaTarefaForm').reset();
}

document.getElementById('btnNovaTarefa').addEventListener('click', () => abrirModalNovaTarefa(null));
document.getElementById('fecharNovaTarefa').addEventListener('click', fecharModalNovaTarefa);
document.getElementById('btnCancelarTarefa').addEventListener('click', fecharModalNovaTarefa);
document.getElementById('modalNovaTarefa').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalNovaTarefa();
});

document.getElementById('novaTarefaForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarTarefa');
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = 'Salvando…';

  try {
    if (!state.empresaId) { toast('Sessão não iniciada. Recarregue a página.', 'error'); return; }
    const tarefaId = document.getElementById('tarefaId').value;
    const obj = {
      id:          tarefaId || document.getElementById('tarefaId').dataset.novoId,
      intimacao_id: document.getElementById('tarefaIntimacaoId').value || null,
      empresa_id:  state.empresaId,
      pasta_id:    document.getElementById('tarefaPastaSelect').value || null,
      titulo:      document.getElementById('tTitulo').value.trim(),
      tipo:        document.getElementById('tTipo').value,
      prioridade:  document.getElementById('tPrioridade').value,
      responsavel: getSelectedResps('tarefaRespPicker'),
      prazo:       document.getElementById('tPrazo').value || null,
      descricao:   document.getElementById('tDescricao').value.trim() || null,
      status:      document.getElementById('tStatus').value || 'pendente',
    };

    if (!obj.titulo) { toast('Informe o título da tarefa.', 'error'); return; }
    if (!obj.responsavel) { toast('Selecione o responsável pela tarefa.', 'error'); return; }
    const saveReq = tarefaId
      ? db.from('tarefas_lhub').update(obj).eq('id', tarefaId).eq('empresa_id', state.empresaId)
      : db.from('tarefas_lhub').insert(obj);
    const tOut    = new Promise((_, r) => setTimeout(() => r(new Error('Sem resposta do banco em 12s. Verifique as políticas RLS.')), 12000));
    let { data: salva, error } = await Promise.race([saveReq.select('*').single(), tOut]);
    if (!tarefaId && error?.code === '23505') {
      // Reenvio da mesma tentativa após perda da confirmação. Nunca deduplicar pelo título.
      let consulta = db.from('tarefas_lhub').select('*').eq('id', obj.id).eq('empresa_id', obj.empresa_id);
      if (obj.intimacao_id) consulta = consulta.eq('intimacao_id', obj.intimacao_id);
      ({data: salva, error} = await consulta.single());
    }
    if (error) { toast('Erro: ' + error.message, 'error'); return; }
    const nova = dbParaTarefa(salva || obj);
    _stateUpsert(state.tarefas, nova);
    logAuditoria(tarefaId ? 'editar' : 'criar', 'tarefas_lhub', obj.id, `Tarefa ${tarefaId ? 'editada' : 'criada'}: ${obj.titulo}`);
    fecharModalNovaTarefa();
    if (state.currentPastaId) renderTarefasNaPasta();
    toast('Tarefa salva');
    renderTarefasAba(); renderDashboard(); globalThis.NGPrazos?.refreshNative();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    console.error('[tarefa] exception:', err);
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar Tarefa';
  }
});

async function excluirTarefa(id) {
  if (!confirm('Confirmar exclusão desta tarefa?')) return;
  const t = state.tarefas.find(x => x.id === id);
  const { error } = await db.from('tarefas_lhub').delete().eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  logAuditoria('excluir', 'tarefas_lhub', id, `Tarefa excluída: ${t?.titulo || '—'}`);
  _stateRemove(state.tarefas, id);
  toast('Tarefa excluída');
  renderTarefasAba(); renderDashboard(); globalThis.NGPrazos?.refreshNative();
  if (typeof renderTarefasNaPasta === 'function') renderTarefasNaPasta();
}

async function alterarStatusTarefa(id, novoStatus) {
  const empresa = state.empresaId;
  const usuario = state.user?.id;
  try {
    const {data: salva, error} = await db.from('tarefas_lhub').update({status:novoStatus})
      .eq('id', id).eq('empresa_id', empresa).select('*').single();
    if (empresa !== state.empresaId || usuario !== state.user?.id) return;
    if (error || !salva) throw new Error(error?.message || 'Tarefa indisponível.');
    _stateUpsert(state.tarefas, dbParaTarefa(salva));
  } catch (erro) {
    if (empresa !== state.empresaId || usuario !== state.user?.id) return;
    toast('Não foi possível confirmar a alteração. ' + erro.message, 'error');
  }
  renderTarefasAba(); renderDashboard(); globalThis.NGPrazos?.refreshNative();
  // Se o usuário está na aba de tarefas de uma pasta, atualiza aquele kanban também
  if (typeof renderTarefasNaPasta === 'function') renderTarefasNaPasta();
}

// ──────────────────────────────────────────────────────────────────────
// RENDER TAREFAS ABA — lê state.tarefas
// ──────────────────────────────────────────────────────────────────────
const TIPO_TAG_TAREFA = {
  'Contato com cliente':     { cls:'tag--area',         label:'Cliente' },
  'Contato com órgão':       { cls:'tag--type',         label:'Órgão' },
  'Pesquisa jurídica':       { cls:'tag--encerramento', label:'Pesquisa' },
  'Elaboração de documento': { cls:'tag--area',         label:'Documento' },
  'Diligência interna':      { cls:'tag--urgent',       label:'Diligência' },
  'Reunião':                 { cls:'tag--reuniao-t',    label:'Reunião' },
  'Outro':                   { cls:'tag--lembrete',     label:'Outro' },
};

function tarefaCard(t) {
  const diff     = t.dataLimite ? daysUntil(t.dataLimite) : null;
  const urgente  = diff !== null && diff <= 3;
  const priorCls = t.prioridade === 'Alta' || t.prioridade === 'Urgente' ? 'tarefa-card--alta'
                 : t.prioridade === 'Baixa' ? 'tarefa-card--normal'
                 : 'tarefa-card--normal';
  const tagInfo  = TIPO_TAG_TAREFA[t.tipo] ?? { cls:'tag--lembrete', label: t.tipo };
  const statusVal = t.status === 'Concluída' ? 'concluida'
    : t.status === 'Em andamento' ? 'em_andamento' : 'pendente';
  const id = escAttr(t.id);

  const acoes = podeEditarRegistro() ? `
    <div class="tarefa-actions">
      <button class="btn-icon" title="Editar" onclick="event.stopPropagation();abrirModalNovaTarefa('${id}')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
          <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
      </button>
      ${podeExcluirRegistro() ? `<button class="btn-icon btn-icon--danger" title="Excluir" onclick="event.stopPropagation();excluirTarefa('${id}')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
          <path d="M10 11v6M14 11v6M9 6V4h6v2"/>
        </svg>
      </button>` : ''}
    </div>` : '';

  return `<article class="tarefa-card ${priorCls}" draggable="${podeEditarRegistro()}" data-id="${id}" data-status="${escAttr(statusVal)}">
    <div class="tarefa-card-header">
      <div class="tarefa-tags">
        <span class="tag ${escAttr(tagInfo.cls)}">${escHtml(tagInfo.label)}</span>
        ${t.prioridade === 'Alta' || t.prioridade === 'Urgente' ? `<span class="tag tag--urgent">${escHtml(t.prioridade)}</span>` : ''}
      </div>
      ${acoes}
    </div>
    <p class="tarefa-titulo">${escHtml(t.titulo)}</p>
    <p class="tarefa-desc">${escHtml(t.descricao || '')}</p>
    <div class="tarefa-footer">
      <div class="tarefa-resp">
        ${avatarGroup(t.responsavel)}
      </div>
      <span class="tarefa-prazo ${urgente ? 'tarefa-prazo--urgente' : ''}">⏱ ${t.dataLimite ? formatDate(t.dataLimite) : '—'}</span>
    </div>
    ${podeEditarRegistro() ? `<select class="tarefa-status-sel" onchange="alterarStatusTarefa('${id}',this.value)">
      <option value="pendente" ${statusVal==='pendente' ? 'selected' : ''}>Pendente</option>
      <option value="em_andamento" ${statusVal==='em_andamento' ? 'selected' : ''}>Em andamento</option>
      <option value="concluida" ${statusVal==='concluida' ? 'selected' : ''}>Concluída</option>
    </select>` : ''}
  </article>`;
}

// Limite visível por coluna; expandido com "Mostrar mais"
const TAREFAS_POR_COLUNA = 10;
const _tarefasLimite = { pendente: TAREFAS_POR_COLUNA, andamento: TAREFAS_POR_COLUNA, concluida: TAREFAS_POR_COLUNA };

function _renderColuna(colId, items, limiteKey, emptyMsg) {
  const lim    = _tarefasLimite[limiteKey];
  const slice  = items.slice(0, lim);
  const resto  = items.length - slice.length;
  const botao  = resto > 0
    ? `<button class="btn-mostrar-mais" onclick="_expandirColuna('${limiteKey}',${items.length})">Mostrar mais ${resto} tarefa${resto !== 1 ? 's' : ''} ↓</button>`
    : (items.length > TAREFAS_POR_COLUNA
        ? `<button class="btn-mostrar-mais btn-mostrar-mais--recolher" onclick="_recolherColuna('${limiteKey}')">Recolher ↑</button>`
        : '');
  document.getElementById(colId).innerHTML =
    (slice.length ? slice.map(tarefaCard).join('') : `<div class="empty-state">${emptyMsg}</div>`) + botao;
}

function _expandirColuna(key, total) {
  _tarefasLimite[key] = total;
  renderTarefasAba();
}

function _recolherColuna(key) {
  _tarefasLimite[key] = TAREFAS_POR_COLUNA;
  renderTarefasAba();
}

function normalizarResponsavelTarefa(nome) {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

function responsaveisDaTarefa(tarefa) {
  return String(tarefa.responsavel || '').split(/[;,]/).map(nome => nome.trim()).filter(Boolean);
}

let _tarefasFiltroSessao = null;
function atualizarFiltroResponsaveisTarefas() {
  const select = document.getElementById('filtroTarefasResponsavel');
  if (!select) return;
  const sessao = JSON.stringify([state.empresaId, state.user?.id || state.meuPerfil?.id,
    normalizarResponsavelTarefa(state.meuPerfil?.nome)]);
  const nomes = new Map();
  for (const nome of [...(state.usuarios || []).map(u => u.nome), ...state.tarefas.flatMap(responsaveisDaTarefa)]) {
    const chave = normalizarResponsavelTarefa(nome);
    if (chave && !nomes.has(chave)) nomes.set(chave, String(nome).trim());
  }
  const anterior = sessao === _tarefasFiltroSessao ? select.value : 'meu';
  select.innerHTML = '<option value="meu">Minhas tarefas</option><option value="">Todas as tarefas</option>' +
    [...nomes.entries()].sort((a,b) => a[1].localeCompare(b[1], 'pt-BR')).map(([key,nome]) =>
      `<option value="pessoa:${escAttr(key)}">${escHtml(nome)}</option>`).join('') +
    '<option value="sem-responsavel">Sem responsável</option>';
  select.value = anterior === '' || anterior === 'meu' || anterior === 'sem-responsavel' ||
    (anterior.startsWith('pessoa:') && nomes.has(anterior.slice(7))) ? anterior : 'meu';
  if (sessao !== _tarefasFiltroSessao) {
    Object.keys(_tarefasLimite).forEach(key => { _tarefasLimite[key] = TAREFAS_POR_COLUNA; });
  }
  _tarefasFiltroSessao = sessao;
}

function tarefasFiltradas() {
  const busca  = (document.getElementById('buscaTarefas')?.value ?? '').toLowerCase();
  const tipo   = document.getElementById('filtroTarefasTipo')?.value ?? '';
  const status = document.getElementById('filtroTarefasStatus')?.value ?? '';
  const filtro = document.getElementById('filtroTarefasResponsavel')?.value ?? 'meu';
  return filtrarListaTarefas(state.tarefas, busca, tipo, status, filtro);
}

function filtrarListaTarefas(tarefas, busca, tipo, status, filtro) {
  const termo = normalizarResponsavelTarefa(busca);
  const tipoNormalizado = normalizarResponsavelTarefa(tipo);
  const alvo = filtro === 'meu' ? normalizarResponsavelTarefa(state.meuPerfil?.nome)
    : filtro.startsWith('pessoa:') ? filtro.slice(7) : '';
  return tarefas.filter(t => {
    const nomes = responsaveisDaTarefa(t).map(normalizarResponsavelTarefa);
    const responsavel = filtro === '' || (filtro === 'sem-responsavel' ? !nomes.length : !!alvo && nomes.includes(alvo));
    const m = !termo || [t.titulo, t.descricao].some(v => normalizarResponsavelTarefa(v).includes(termo));
    const situacao = status === 'abertas' ? t.status !== 'Concluída' : !status || t.status === status;
    return responsavel && m && (!tipoNormalizado || normalizarResponsavelTarefa(t.tipo) === tipoNormalizado) && situacao;
  });
}

function renderTarefasAba() {
  atualizarFiltroResponsaveisTarefas();
  const busca  = document.getElementById('buscaTarefas')?.value ?? '';
  const tipo   = document.getElementById('filtroTarefasTipo')?.value ?? '';
  const status = document.getElementById('filtroTarefasStatus')?.value ?? '';
  const lista = tarefasFiltradas();

  const pendentes  = lista.filter(t => t.status === 'Pendente');
  const andamento  = lista.filter(t => t.status === 'Em andamento');
  const concluidas = lista.filter(t => t.status === 'Concluída');

  // Com filtro ativo: expande para mostrar todos os resultados sem truncar
  // Sem filtro: garante mínimo de TAREFAS_POR_COLUNA para o "Mostrar mais" funcionar
  if (busca || tipo || status) {
    _tarefasLimite.pendente  = Math.max(pendentes.length,  TAREFAS_POR_COLUNA);
    _tarefasLimite.andamento = Math.max(andamento.length,  TAREFAS_POR_COLUNA);
    _tarefasLimite.concluida = Math.max(concluidas.length, TAREFAS_POR_COLUNA);
  } else {
    // Ao limpar filtro, não recolhe abaixo do mínimo
    _tarefasLimite.pendente  = Math.max(_tarefasLimite.pendente,  TAREFAS_POR_COLUNA);
    _tarefasLimite.andamento = Math.max(_tarefasLimite.andamento, TAREFAS_POR_COLUNA);
    _tarefasLimite.concluida = Math.max(_tarefasLimite.concluida, TAREFAS_POR_COLUNA);
  }

  _renderColuna('colTarefasPendentes',  pendentes,  'pendente',  'Nenhuma tarefa pendente.');
  _renderColuna('colTarefasAndamento',  andamento,  'andamento', 'Nenhuma em andamento.');
  _renderColuna('colTarefasConcluidas', concluidas, 'concluida', 'Nenhuma concluída.');

  document.getElementById('countTarefasPendentes').textContent  = pendentes.length;
  document.getElementById('countTarefasAndamento').textContent  = andamento.length;
  document.getElementById('countTarefasConcluidas').textContent = concluidas.length;
  if (typeof updateMobileKanbanCounts === 'function') updateMobileKanbanCounts();
}

function exportarTarefasCSV() {
  atualizarFiltroResponsaveisTarefas();
  const lista = tarefasFiltradas();
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const pastaNr = id => state.pastas.find(p => p.id === id)?.numero || '—';
  exportarCSV(lista.map(t => ({
    titulo:      t.titulo,
    tipo:        t.tipo,
    prioridade:  t.prioridade,
    status:      t.status,
    responsavel: (t.responsavel || '').replace(/;/g, ', '),
    prazo:       t.dataLimite ? formatDate(t.dataLimite) : '—',
    pasta:       t.pastaId ? pastaNr(t.pastaId) : '—',
    descricao:   t.descricao,
  })), [
    { label: 'Título',      key: 'titulo' },
    { label: 'Tipo',        key: 'tipo' },
    { label: 'Prioridade',  key: 'prioridade' },
    { label: 'Status',      key: 'status' },
    { label: 'Responsável', key: 'responsavel' },
    { label: 'Prazo Limite',key: 'prazo' },
    { label: 'N° Pasta',    key: 'pasta' },
    { label: 'Descrição',   key: 'descricao' },
  ], `tarefas_${hoje}.csv`);
}

document.getElementById('btnExportarTarefas')?.addEventListener('click', exportarTarefasCSV);

document.getElementById('buscaTarefas')?.addEventListener('input', renderTarefasAba);
document.getElementById('filtroTarefasTipo')?.addEventListener('change', renderTarefasAba);
document.getElementById('filtroTarefasStatus')?.addEventListener('change', renderTarefasAba);
document.getElementById('filtroTarefasResponsavel')?.addEventListener('change', () => {
  Object.keys(_tarefasLimite).forEach(key => { _tarefasLimite[key] = TAREFAS_POR_COLUNA; });
  renderTarefasAba();
});

// ──────────────────────────────────────────────────────────────────────
// DRAG-AND-DROP — mover tarefa entre colunas do kanban
// Funciona tanto no kanban de Atividades quanto no da Pasta.
// ──────────────────────────────────────────────────────────────────────
const _tarefaStatusMap = {
  // Atividades
  colTarefasPendentes:  'pendente',
  colTarefasAndamento:  'em_andamento',
  colTarefasConcluidas: 'concluida',
  // Pasta
  ptabTarefPendentes:   'pendente',
  ptabTarefAndamento:   'em_andamento',
  ptabTarefConcluidas:  'concluida',
};

function initTarefaKanbanDrag(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;

  let _dragId = null;

  // delegação em vez de re-bind a cada re-render
  container.addEventListener('dragstart', e => {
    const card = e.target.closest('.tarefa-card[data-id]');
    if (!card || !podeEditarRegistro()) return;
    _dragId = card.dataset.id;
    setTimeout(() => card.classList.add('is-dragging'), 0);
    e.dataTransfer.effectAllowed = 'move';
  });

  container.addEventListener('dragend', e => {
    _dragId = null;
    const card = e.target.closest('.tarefa-card[data-id]');
    if (card) card.classList.remove('is-dragging');
    container.querySelectorAll('.board-col-body.drag-over')
      .forEach(c => c.classList.remove('drag-over'));
  });

  container.addEventListener('dragover', e => {
    const col = e.target.closest('.board-col-body');
    if (!col || !_dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    container.querySelectorAll('.board-col-body').forEach(c => c.classList.remove('drag-over'));
    col.classList.add('drag-over');
  });

  container.addEventListener('dragleave', e => {
    const col = e.target.closest('.board-col-body');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drag-over');
  });

  container.addEventListener('drop', async e => {
    const col = e.target.closest('.board-col-body');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('drag-over');
    const novoStatus = _tarefaStatusMap[col.id];
    if (!_dragId || !novoStatus) { _dragId = null; return; }
    const id = _dragId;
    _dragId = null;
    // Não mover se já está na mesma coluna
    const card = container.querySelector(`.tarefa-card[data-id="${id}"]`);
    if (!card || card.dataset.status === novoStatus) return;
    await alterarStatusTarefa(id, novoStatus);
  });
}

// Inicializa drag para os dois kanban de tarefas
initTarefaKanbanDrag('#subtab-tarefas');
initTarefaKanbanDrag('#ptab-tarefas');

// Touch drag — usa o sistema genérico de core.js
registerTouchKanban('#subtab-tarefas', {
  colTarefasPendentes:  'pendente',
  colTarefasAndamento:  'em_andamento',
  colTarefasConcluidas: 'concluida',
}, async (id, novoStatus) => {
  const card = document.querySelector(`#subtab-tarefas .tarefa-card[data-id="${id}"]`);
  if (podeEditarRegistro() && card && card.dataset.status !== novoStatus) await alterarStatusTarefa(id, novoStatus);
});

registerTouchKanban('#ptab-tarefas', {
  ptabTarefPendentes:  'pendente',
  ptabTarefAndamento:  'em_andamento',
  ptabTarefConcluidas: 'concluida',
}, async (id, novoStatus) => {
  const card = document.querySelector(`#ptab-tarefas .tarefa-card[data-id="${id}"]`);
  if (podeEditarRegistro() && card && card.dataset.status !== novoStatus) await alterarStatusTarefa(id, novoStatus);
});
