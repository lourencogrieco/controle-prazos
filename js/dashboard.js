// Integrated deadlines are a projection only; native historical rows stay intact.
function _dashboardPrazos(todos = _dashboardMostrarTodos()) {
  const ng=window.NGPrazos;
  if(!ng?.active) return state.prazos.filter(p=>p.status !== 'Cancelado' && _dashboardResponsavelEhUsuario(p.responsavel, todos));
  const d=ng.getDashboard();
  return d.tasks.filter(t=>t.phase !== 'Cancelado').filter(t=>todos || (!!d.user?.id && (t.responsibleIds || [t.lawyer]).includes(d.user.id))).map(t=>({
    id:t.id,integrated:true,cliente:t.client||t.cnj||t.title,pastaNr:t.cnj,
    tipoPrazo:t.title,prazoFatal:t.due,status:t.phase,completed_by:t.completed_by,completed_name:t.completed_name,completed_at:t.completed_at,responsavel:t.responsibleLabel||d.lawyers[t.lawyer]||'Não informado'
  }));
}

// ──────────────────────────────────────────────────────────────────────
// NAV BADGES
// ──────────────────────────────────────────────────────────────────────
function _dashboardVisaoEmpresa() {
  return state.meuPerfil?.perfil === 'socio_fundador';
}

function _dashboardNomeNormalizado(valor) {
  return String(valor || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

let _dashboardFiltroSessao = null;
function _dashboardPrepararFiltro() {
  const select = document.getElementById('dashboardEscopo');
  if (!select) return;
  const sessao = JSON.stringify([state.empresaId, state.user?.id || state.meuPerfil?.id,
    _dashboardNomeNormalizado(state.meuPerfil?.nome)]);
  if (sessao !== _dashboardFiltroSessao) {
    select.value = 'meu';
    _dashboardFiltroSessao = sessao;
  }
}

function _dashboardMostrarTodos() {
  _dashboardPrepararFiltro();
  return document.getElementById('dashboardEscopo')?.value === 'todos';
}

function _dashboardHoje() {
  return new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

function _dashboardResponsavelEhUsuario(responsaveis, todos = _dashboardMostrarTodos()) {
  if (todos) return true;
  const meuNome = _dashboardNomeNormalizado(state.meuPerfil?.nome);
  if (!meuNome) return false;
  return String(responsaveis || '').split(/[;,]/)
    .map(_dashboardNomeNormalizado)
    .filter(Boolean)
    .includes(meuNome);
}

function _dashboardIntimacaoDoUsuario(intimacao) {
  if (window.NGPrazos?.active && typeof intimacaoNoEscopo === 'function')
    return intimacaoNoEscopo(intimacao, _dashboardMostrarTodos() ? 'todos' : 'meu', escopoPessoalIntimacoes());
  if (_dashboardVisaoEmpresa()) return true;
  const pasta = state.pastas.find(p => p.id === intimacao?.pastaId);
  return !!pasta && _dashboardResponsavelEhUsuario(pasta.advogado, false);
}

function renderNavBadges() {
  const badge = document.getElementById('navBadgePrazos');
  if (!badge) return;
  const urgentes = _dashboardPrazos(_dashboardVisaoEmpresa()).filter(p => {
    if (p.status === 'Concluído') return false;
    return daysUntil(p.prazoFatal) <= 3;
  }).length;
  if (urgentes > 0) {
    badge.textContent = urgentes;
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '';
    badge.classList.add('hidden');
  }
}

// ──────────────────────────────────────────────────────────────────────
// NAVEGAR PARA PRAZO ESPECÍFICO
// ──────────────────────────────────────────────────────────────────────
function navegarParaPrazo(prazoId) {
  navegarPara('atividades');
  document.querySelector('.subtab[data-subtab="prazos"]')?.click();
  const painel = window.NGPrazos;
  if (!painel?.open(prazoId)) painel?.open('native:' + prazoId);
}

function navegarParaTarefa(tarefaId) {
  navegarPara('atividades');
  setTimeout(() => {
    const btnTarefas = document.querySelector('.subtab[data-subtab="tarefas"]');
    if (btnTarefas) btnTarefas.click();
    const filtroStatus = document.getElementById('filtroTarefasStatus');
    const filtroTipo = document.getElementById('filtroTarefasTipo');
    const busca = document.getElementById('buscaTarefas');
    if (filtroStatus) filtroStatus.value = '';
    if (filtroTipo) filtroTipo.value = '';
    if (busca) busca.value = '';
    if (typeof atualizarFiltroResponsaveisTarefas === 'function') atualizarFiltroResponsaveisTarefas();
    const responsavel = document.getElementById('filtroTarefasResponsavel');
    if (responsavel) responsavel.value = _dashboardMostrarTodos() ? '' : 'meu';
    if (typeof renderTarefasAba === 'function') renderTarefasAba();
    setTimeout(() => {
      const card = document.querySelector(`.tarefa-card[data-id="${CSS.escape(tarefaId)}"]`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('highlight-row');
        setTimeout(() => card.classList.remove('highlight-row'), 2000);
      }
    }, 200);
  }, 100);
}

function navegarParaPrazosDeHoje() {
  navegarPara('atividades');
  document.querySelector('.subtab[data-subtab="prazos"]')?.click();
  window.NGPrazos?.showToday?.(_dashboardMostrarTodos());
}

function navegarParaTarefasDoPainel(semResponsavel = false) {
  navegarPara('atividades');
  document.querySelector('.subtab[data-subtab="tarefas"]')?.click();
  if (typeof atualizarFiltroResponsaveisTarefas === 'function') atualizarFiltroResponsaveisTarefas();
  const responsavel = document.getElementById('filtroTarefasResponsavel');
  if (responsavel) responsavel.value = semResponsavel ? 'sem-responsavel' : _dashboardMostrarTodos() ? '' : 'meu';
  for (const id of ['buscaTarefas','filtroTarefasTipo']) {
    const el = document.getElementById(id); if (el) el.value = '';
  }
  document.getElementById('filtroTarefasStatus').value = 'abertas';
  if (typeof renderTarefasAba === 'function') renderTarefasAba();
}

function navegarParaEvento(eventoId) {
  const evento = agendaEventos.find(e => e.id === eventoId);
  navegarPara('agenda');
  setTimeout(() => {
    if (evento?.data) {
      const [ano, mes] = evento.data.split('-').map(Number);
      calAno = ano;
      calMes = mes - 1;
      calDataSelecionada = evento.data;
      renderCalendario();
      selecionarDia(evento.data);
    }
    setTimeout(() => {
      const item = document.querySelector(`.ev-item[data-evento-id="${CSS.escape(eventoId)}"]`);
      if (item) {
        item.scrollIntoView({ behavior: 'smooth', block: 'center' });
        item.classList.add('highlight-row');
        setTimeout(() => item.classList.remove('highlight-row'), 2000);
      }
    }, 160);
  }, 100);
}

function abrirRisco(tipo) {
  if (tipo === 'prazos_vencidos') {
    navegarPara('atividades');
    document.querySelector('[data-subtab=prazos]')?.click();
    window.NGPrazos?.showPeriod?.('anteriores', _dashboardMostrarTodos());
    return;
  }
  if (tipo === 'intimacoes_pendentes') {
    navegarPara('atividades');
    setTimeout(() => {
      document.querySelector('[data-subtab=intimacoes]')?.click();
      const st = document.getElementById('filtroIntimacoesStatus');
      const de = document.getElementById('filtroIntimacoesDe');
      const ate = document.getElementById('filtroIntimacoesAte');
      if (st) st.value = 'pendente';
      const advogado = document.getElementById('filtroDestinatarioIntimacoes');
      if (advogado) advogado.value = _dashboardMostrarTodos() ? 'todos' : 'meu';
      const busca = document.getElementById('buscaIntimacoes');
      const vinculo = document.getElementById('filtroIntimacoesVinculo');
      if (busca) busca.value = '';
      if (vinculo) vinculo.value = '';
      if (de) de.value = '';
      if (ate) ate.value = '';
      renderIntimacoesAba();
    }, 80);
    return;
  }
  if (tipo === 'tarefas_sem_responsavel') {
    if (_dashboardMostrarTodos() && _dashboardVisaoEmpresa()) navegarParaTarefasDoPainel(true);
    return;
  }
  if (tipo === 'financeiro_vencido') navegarPara('financeiro');
}

// ──────────────────────────────────────────────────────────────────────
// DASHBOARD
// ──────────────────────────────────────────────────────────────────────
function renderDashboard() {
  _dashboardPrepararFiltro();
  const hojePainel = _dashboardHoje();
  const dataEl = document.getElementById('dashboardData');
  if (dataEl) dataEl.textContent = `Hoje · ${hojePainel.split('-').reverse().join('/')}`;
  const tarefasPainel = state.tarefas.filter(t => _dashboardResponsavelEhUsuario(t.responsavel));
  const prazosPainel = _dashboardPrazos();
  const eventosPainel = _dashboardMostrarTodos() ? agendaEventos : agendaEventos.filter(eventoDaMinhaAgenda);

  const tarefasPendentes = tarefasPainel.filter(t => t.status !== 'Concluída').length;
  const prazosHoje = prazosPainel.filter(p => {
    if (p.status === 'Concluído') return false;
    return p.prazoFatal === hojePainel;
  }).length;
  const prazosVencidos = prazosPainel.filter(p =>
    p.status !== 'Concluído' && p.prazoFatal && p.prazoFatal < hojePainel
  ).length;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('dashTarefasPendentes', tarefasPendentes);
  set('dashTarefasLabel',     `Tarefa${tarefasPendentes !== 1 ? 's' : ''} a fazer`);
  set('dashPrazosHoje',     prazosHoje);
  set('dashPrazosVencidos',   prazosVencidos);

  renderDashboardRiscos();
  const integrated=window.NGPrazos?.active, connection=integrated?window.NGPrazos.getDashboard():null;
  const source=document.getElementById('dashPrazosFonte');
  if(source){source.hidden=!integrated;source.textContent=connection?(connection.error?'Atualização de prazos indisponível. Confira a conexão; os últimos dados carregados foram preservados.':connection.loaded?'Prazos do controle integrado · atualizados às '+new Date(connection.updatedAt).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Conectando aos prazos do controle integrado…'):'';}
  if(integrated&&!connection.loaded){set('dashPrazosHoje','—');set('dashPrazosVencidos','—');set('riskPrazosVencidos','—');}

  // ── Alertas de prazos urgentes ─────────────────────────────────────
  const alertas = prazosPainel.filter(p => {
    if (p.status === 'Concluído') return false;
    return p.prazoFatal === hojePainel;
  }).sort((a, b) => (a.prazoFatal || '').localeCompare(b.prazoFatal || ''));

  const alertaEl = document.getElementById('dashAlertasPrazos');
  if (alertaEl) {
    if (alertas.length > 0) {
      alertaEl.innerHTML = `<div class="dash-alerta-strip">
        <span class="dash-alerta-icon">⚠</span>
        <span class="dash-alerta-msg"><strong>${alertas.length} prazo${alertas.length > 1 ? 's' : ''}</strong> para hoje:</span>
        <span class="dash-alerta-list">${alertas.slice(0, 4).map(p => {
          const d = daysUntil(p.prazoFatal);
          const label = d < 0 ? 'Vencido' : d === 0 ? 'Hoje' : `${d}d`;
          return `<span class="dash-alerta-item" onclick="navegarParaPrazo('${escAttr(p.id)}')" title="${escAttr(p.tipoPrazo || '')}">${escHtml(p.cliente || p.pastaNr || '—')} (${escHtml(label)})</span>`;
        }).join('')}${alertas.length > 4 ? `<span class="dash-alerta-item" style="color:var(--mu)">+${alertas.length - 4} mais</span>` : ''}</span>
      </div>`;
      alertaEl.classList.remove('hidden');
    } else {
      alertaEl.innerHTML = '';
      alertaEl.classList.add('hidden');
    }
  }

  const semanaAtual = intervaloFiltroPrazos('atual', null, hojePainel);
  const prazosDaSemana = prazosPainel
    .filter(p => p.status !== 'Concluído' && p.status !== 'Cancelado' && dataNoFiltroPrazos(p.prazoFatal, semanaAtual))
    .sort((a, b) => a.prazoFatal.localeCompare(b.prazoFatal));

  const contPrazos = document.getElementById('dashProximosPrazos');
  if (contPrazos) {
    contPrazos.innerHTML = integrated&&!connection.loaded ? '<p class="dash-empty">Aguardando conexão com o controle de prazos.</p>' : prazosDaSemana.length
      ? prazosDaSemana.map(p => {
          const diff  = daysUntil(p.prazoFatal);
          const cor   = diff <= 3 ? 'var(--red)' : diff <= 7 ? '#e07a17' : 'var(--mu)';
          const [, mes, dia] = p.prazoFatal.split('-');
          const label = p.prazoFatal === hojePainel ? 'Hoje' : dia + '/' + mes;
          const id = escAttr(p.id);
          return `<div class="dash-list-item" style="cursor:pointer" onclick="navegarParaPrazo('${id}')" title="Abrir prazo">
            <span class="dash-item-dot" style="background:${cor}"></span>
            <span class="dash-item-title">${escHtml(p.cliente || p.pastaNr || '—')}</span>
            <span class="dash-item-meta">${escHtml(p.tipoPrazo || '—')}</span>
            <span class="dash-item-days" style="color:${cor}">${escHtml(label)}</span>
          </div>`;
        }).join('')
      : '<div class="dash-empty">Nenhum prazo pendente nesta semana para este filtro.</div>';
  }

  // ── Tarefas pendentes ──────────────────────────────────────────────
  const PRIOR_COR = { Urgente:'var(--red)', Alta:'#e07a17', Normal:'var(--ac)', Baixa:'var(--mu)' };
  const PRIOR_ORD = { Urgente:0, Alta:1, Normal:2, Baixa:3 };

  const tarefasLista = tarefasPainel
    .filter(t => t.status !== 'Concluída')
    .sort((a, b) => (PRIOR_ORD[a.prioridade] ?? 2) - (PRIOR_ORD[b.prioridade] ?? 2))
    .slice(0, 6);

  const contTarefas = document.getElementById('dashTarefasLista');
  if (contTarefas) {
    contTarefas.innerHTML = tarefasLista.length
      ? tarefasLista.map(t => {
          const cor  = PRIOR_COR[t.prioridade] || 'var(--mu)';
          const dias = t.dataLimite
            ? (() => { const d = daysUntil(t.dataLimite); return d < 0 ? ' · vencida' : d === 0 ? ' · hoje' : ` · ${d}d`; })()
            : '';
          const id = escAttr(t.id);
          return `<div class="dash-list-item" style="cursor:pointer" onclick="navegarParaTarefa('${id}')" title="Ver tarefa na aba de atividades">
            <span class="dash-item-dot" style="background:${cor}"></span>
            <span class="dash-item-title">${escHtml(t.titulo || '—')}</span>
            <span class="dash-item-meta">${escHtml(`${t.tipo || '—'}${dias}`)}</span>
          </div>`;
        }).join('')
      : '<div class="dash-empty">Nenhuma tarefa em aberto.</div>';
  }

  renderDashProdutividade();

  // ── Agenda da semana ───────────────────────────────────────────────
  const fim = new Date(hojePainel + 'T12:00:00Z');
  fim.setUTCDate(fim.getUTCDate() + 7);
  const periodo = { inicio: hojePainel, fim: fim.toISOString().slice(0, 10) };
  const TIPO_COR_AG = {
    'Prazo':      'var(--red)',
    'Audiência':  '#1890d8',
    'Reunião':    '#1d8b60',
    'Diligência': '#e07a17',
    'Lembrete':   'var(--mu)',
  };

  const eventosSemana = eventosNoPeriodoAgenda(eventosPainel, periodo);
  const restantes = Math.max(0, eventosSemana.length - 6);
  set('dashAgendaRestantes', restantes ? `Mais ${restantes} compromisso${restantes === 1 ? '' : 's'}` : '');
  const verTodos = document.getElementById('dashAgendaVerTodos');
  if (verTodos) {
    verTodos.hidden = !eventosSemana.length;
    verTodos.onclick = () => abrirSemanaDoPainel(periodo, _dashboardMostrarTodos());
  }
  const contAgenda = document.getElementById('dashAgendaSemana');
  if (contAgenda) {
    contAgenda.innerHTML = eventosSemana.length
      ? eventosSemana.slice(0, 6).map(e => {
          const [, mm, dd] = e.data.split('-');
          const cor  = TIPO_COR_AG[e.tipo] || 'var(--mu)';
          const hora = e.hora ? ` · ${String(e.hora).slice(0,5)}` : '';
          const id = escAttr(e.id);
          return `<div class="dash-list-item" style="cursor:pointer" onclick="navegarParaEvento('${id}')" title="Ver compromisso na agenda">
            <span class="dash-date-chip">${dd}/${mm}</span>
            <span class="dash-item-title">${escHtml(e.titulo || '—')}</span>
            <span class="dash-item-meta" style="color:${cor}">${escHtml(`${e.tipo || '—'}${hora}`)}</span>
          </div>`;
        }).join('')
      : '<div class="dash-empty">Nenhum evento esta semana.</div>';
  }
}

function renderDashboardRiscos() {
  const hoje = _dashboardHoje();
  const prazosVencidos = _dashboardPrazos()
    .filter(p => p.status !== 'Concluído' && p.prazoFatal && p.prazoFatal < hoje)
    .sort((a, b) => (a.prazoFatal || '').localeCompare(b.prazoFatal || ''));
  const intimacoesPendentes = (typeof caixaDeIntimacoes === 'function' ? caixaDeIntimacoes() : state.intimacoes)
    .filter(i => !i.arquivoPessoal)
    .filter(_dashboardIntimacaoDoUsuario)
    .filter(i => (i.status || 'pendente') === 'pendente')
    .sort((a, b) => (b.dataPublicacao || '').localeCompare(a.dataPublicacao || ''));
  const tarefasSemResp = state.tarefas
    .filter(t => _dashboardMostrarTodos() && _dashboardVisaoEmpresa() && t.status !== 'Concluída' && !(t.responsavel || '').trim());
  const cobrancasVencidas = state.cobrancas
    .filter(c => _dashboardVisaoEmpresa() && c.status !== 'pago' && c.vencimento && c.vencimento < hoje)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('riskPrazosVencidos', prazosVencidos.length);
  set('riskIntimacoesPendentes', intimacoesPendentes.length);
  set('riskTarefasSemResponsavel', tarefasSemResp.length);
  set('riskFinanceiroVencido', cobrancasVencidas.length);

  const riscos = [
    ...prazosVencidos.slice(0, 3).map(p => ({
      nivel: 'danger',
      titulo: p.cliente || p.pastaNr || 'Prazo sem cliente',
      meta: `${p.tipoPrazo || 'Prazo'} · venceu em ${formatDate(p.prazoFatal)}`,
      acao: `navegarParaPrazo('${escAttr(p.id)}')`,
    })),
    ...intimacoesPendentes.slice(0, 2).map(i => ({
      nivel: 'warn',
      titulo: i.processo || 'Intimação sem processo',
      meta: `${i.tribunal || 'Tribunal'} · publicada em ${formatDate(i.dataPublicacao)}`,
      acao: `abrirRisco('intimacoes_pendentes')`,
    })),
    ...cobrancasVencidas.slice(0, 2).map(c => ({
      nivel: 'danger',
      titulo: c.clienteNome || c.descricao || 'Cobrança vencida',
      meta: `${typeof formatCurrency === 'function' ? formatCurrency(c.valor) : c.valor} · venceu em ${formatDate(c.vencimento)}`,
      acao: `abrirRisco('financeiro_vencido')`,
    })),
    ...tarefasSemResp.slice(0, 2).map(t => ({
      nivel: 'warn',
      titulo: t.titulo || 'Tarefa sem título',
      meta: `${t.tipo || 'Tarefa'} · sem responsável definido`,
      acao: `navegarParaTarefa('${escAttr(t.id)}')`,
    })),
  ].slice(0, 6);

  const listEl = document.getElementById('dashRiskList');
  if (!listEl) return;
  listEl.innerHTML = riscos.length
    ? riscos.map(r => `<button type="button" class="risk-item risk-item--${escAttr(r.nivel)}" onclick="${escAttr(r.acao)}">
        <span class="risk-dot"></span>
        <span class="risk-copy">
          <strong>${escHtml(r.titulo)}</strong>
          <small>${escHtml(r.meta)}</small>
        </span>
      </button>`).join('')
    : '<div class="dash-empty">Nenhum risco crítico encontrado agora.</div>';
}

// ──────────────────────────────────────────────────────────────────────
// PRODUTIVIDADE DA EQUIPE — visível apenas para perfis gerenciais
// ──────────────────────────────────────────────────────────────────────
function renderDashProdutividade() {
  const secEl = document.getElementById('dashProdutividade');
  if (!secEl) return;

  if (!_dashboardVisaoEmpresa()) {
    secEl.style.display = 'none';
    return;
  }
  secEl.style.display = '';

  // O quadro mantém o alcance histórico existente, agora com rótulo explícito.
  const periEl = document.getElementById('dashProdPeriodo');
  if (periEl) periEl.textContent = 'Todo o histórico';

  // ── Acumula métricas por responsável ────────────────────────────────
  const stats = new Map(); // nome → { prazPend, prazVenc, prazConcl, tarPend, tarConcl }
  const _s = nome => {
    nome = nomeResponsavelProdutividade(nome, state.usuarios || []);
    if (!stats.has(nome)) stats.set(nome, { prazPend:0, prazVenc:0, prazConcl:0, tarPend:0, tarConcl:0 });
    return stats.get(nome);
  };

  const seenPrazos = new Set(), seenTarefas = new Set();
  for (const p of _dashboardPrazos(true)) {
    if (seenPrazos.has(p.id)) continue;
    seenPrazos.add(p.id);
    if (p.status === 'Concluído') {
      _s(autoriaConclusao(p, state.usuarios || []).nome).prazConcl++;
      continue;
    }
    const resps = new Set((p.responsavel || '').split(/[;,]/).map(n => n.trim()).filter(Boolean));
    for (const nome of resps) {
      const s = _s(nome);
      if (daysUntil(p.prazoFatal) < 0) s.prazVenc++;
      else s.prazPend++;
    }
  }
  for (const t of state.tarefas) {
    if (seenTarefas.has(t.id)) continue;
    seenTarefas.add(t.id);
    if (t.status === 'Concluída') {
      _s(autoriaConclusao(t, state.usuarios || []).nome).tarConcl++;
      continue;
    }
    const resps = new Set((t.responsavel || '').split(/[;,]/).map(n => n.trim()).filter(Boolean));
    for (const nome of resps) _s(nome).tarPend++;
  }

  const tableEl = document.getElementById('dashProdTable');
  if (!tableEl) return;

  if (!stats.size) {
    tableEl.innerHTML = '<p class="dash-empty">Nenhum responsável cadastrado nos prazos ou tarefas.</p>';
    return;
  }

  const sorted = [...stats.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));

  const rows = sorted.map(([nome, s]) => {
    const total      = s.prazConcl + s.prazPend + s.prazVenc;
    const taxaPrazo  = total > 0 ? Math.round(s.prazConcl / total * 100) : 0;
    const barW       = taxaPrazo;
    const barCor     = taxaPrazo >= 80 ? '#1d8b60' : taxaPrazo >= 50 ? '#e07a17' : 'var(--red)';

    return `<tr>
      <td>
        <div class="prod-user">
          <span class="avatar" style="width:26px;height:26px;font-size:.54rem;flex-shrink:0">${escHtml(initials(nome))}</span>
          <span class="prod-user-nome">${escHtml(nome)}</span>
        </div>
      </td>
      <td><span class="prod-num ${s.prazVenc > 0 ? 'prod-num--danger' : ''}">${s.prazVenc}</span></td>
      <td><span class="prod-num ${s.prazPend > 0 ? 'prod-num--warn' : 'prod-num--zero'}">${s.prazPend}</span></td>
      <td><span class="prod-num prod-num--ok">${s.prazConcl}</span></td>
      <td><span class="prod-num ${s.tarPend > 0 ? 'prod-num--warn' : 'prod-num--zero'}">${s.tarPend}</span></td>
      <td><span class="prod-num prod-num--ok">${s.tarConcl}</span></td>
      <td>
        <div class="prod-bar-wrap">
          <div class="prod-bar" style="width:${barW}%;background:${barCor}"></div>
        </div>
        <span class="prod-bar-pct" style="color:${barCor}">${taxaPrazo}%</span>
      </td>
    </tr>`;
  }).join('');

  tableEl.innerHTML = `
    <table class="prod-table">
      <thead>
        <tr>
          <th>Responsável</th>
          <th>Prazos vencidos</th>
          <th>Prazos pendentes</th>
          <th>Prazos concluídos</th>
          <th>Tarefas pendentes</th>
          <th>Tarefas concluídas</th>
          <th>Conclusão prazos</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

document.getElementById('dashboardEscopo')?.addEventListener('change', renderDashboard);
