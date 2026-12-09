// ──────────────────────────────────────────────────────────────────────
// AGENDA
// ──────────────────────────────────────────────────────────────────────
const TIPO_COR = { 'Prazo':'prazo', 'Audiência':'audiencia', 'Reunião':'reuniao', 'Diligência':'diligencia', 'Lembrete':'lembrete' };

// agendaEventos é declarado em core.js (carregado antes deste arquivo)

let calAno = new Date().getFullYear();
let calMes = new Date().getMonth();
let calDataSelecionada = null;
let periodoSemanaAgenda = null;
let calendarioExpandido = false;
let chaveExpansaoAgenda = null;

// A seleção do dia controla a lateral. A expansão vale para todo o calendário.
function agendaEstaExpandida() {
  const chave = state.user?.id && state.empresaId
    ? 'agenda:dias-abertos:' + state.empresaId + ':' + state.user.id : null;
  if (chave !== chaveExpansaoAgenda) {
    chaveExpansaoAgenda = chave;
    calendarioExpandido = false;
    if (chave) {
      try {
        const salvo = JSON.parse(sessionStorage.getItem(chave));
        // Versões anteriores guardavam a lista de dias expandidos.
        calendarioExpandido = Array.isArray(salvo) ? salvo.length > 0 : salvo === true;
      } catch { /* O calendário também funciona com armazenamento desativado. */ }
    }
  }
  return calendarioExpandido;
}
function alternarExpansaoAgenda() {
  calendarioExpandido = !agendaEstaExpandida();
  if (chaveExpansaoAgenda) {
    try { sessionStorage.setItem(chaveExpansaoAgenda, JSON.stringify(calendarioExpandido)); }
    catch { /* Mantém a escolha em memória nesta página. */ }
  }
}

let agendaFiltro = 'minha'; // 'todos' | 'minha'

const MESES_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DIAS_PT  = ['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];

function _eventosFiltrados() {
  if (agendaFiltro === 'minha') return agendaEventos.filter(eventoDaMinhaAgenda);
  return agendaEventos;
}

function eventosNoDia(iso) {
  return _eventosFiltrados().filter(e => e.data === iso);
}

function eventosPorTipoNoMes(ano, mes) {
  const prefix = `${ano}-${String(mes + 1).padStart(2, '0')}`;
  const tipos  = {};
  _eventosFiltrados().filter(e => e.data.startsWith(prefix)).forEach(e => {
    tipos[e.tipo] = (tipos[e.tipo] || 0) + 1;
  });
  return tipos;
}

function textoBuscaAgenda(valor) {
  return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function abrirSemanaDoPainel(periodo, todos) {
  aplicarEscopoAgenda(todos ? 'todos' : 'minha');
  document.getElementById('agendaBusca').value = '';
  const [ano, mes] = periodo.inicio.split('-').map(Number);
  calAno = ano;
  calMes = mes - 1;
  calDataSelecionada = periodo.inicio;
  navegarPara('agenda', periodo);
  document.getElementById('agendaSemanaTitulo').focus();
}

function renderBuscaAgenda() {
  const termos = textoBuscaAgenda(document.getElementById('agendaBusca').value).split(/\s+/).filter(Boolean);
  const painel = document.getElementById('agendaBuscaPainel');
  const lista = document.getElementById('agendaBuscaLista');
  const semana = periodoSemanaAgenda;
  document.getElementById('agendaCalendarioMensal').classList.toggle('hidden', !!semana);
  document.getElementById('agendaSemanaCabecalho').hidden = !semana;
  document.getElementById('calHoje').hidden = !!semana;
  painel.classList.toggle('agenda-lista-semanal', !!semana);
  if (semana) document.getElementById('agendaSemanaTitulo').textContent = `${formatDate(semana.inicio)} a ${formatDate(semana.fim)}`;
  painel.hidden = !semana && !termos.length;
  if (painel.hidden) {
    lista.replaceChildren();
    return;
  }
  const eventos = _eventosFiltrados();
  const resultados = (semana ? eventosNoPeriodoAgenda(eventos, semana) : eventos).filter(e => {
    const dataBR = e.data.split('-').reverse().join('/');
    const texto = textoBuscaAgenda([e.titulo, e.local, e.responsavel, e.participantes, e.tipo, dataBR, e.hora].join(' '));
    return termos.every(termo => texto.includes(termo));
  }).sort((a, b) => a.data.localeCompare(b.data) || (a.hora || '').localeCompare(b.hora || ''));
  document.getElementById('agendaBuscaStatus').textContent = resultados.length
    ? resultados.length + (resultados.length === 1 ? ' compromisso encontrado' : ' compromissos encontrados')
    : 'Nenhum compromisso encontrado nesta agenda.';
  lista.innerHTML = resultados.map(e => {
    const detalhe = [e.data.split('-').reverse().join('/'), e.hora?.slice(0, 5), e.responsavel].filter(Boolean).join(' · ');
    return `<button type="button" class="agenda-resultado" data-id="${escAttr(e.id)}"><strong>${escHtml(e.titulo || '—')}</strong><small>${escHtml(detalhe)}</small></button>`;
  }).join('');
}

document.getElementById('agendaBusca').addEventListener('input', renderBuscaAgenda);
document.getElementById('agendaBuscaLista').addEventListener('click', e => {
  const botao = e.target.closest('button[data-id]');
  const evento = botao && _eventosFiltrados().find(item => item.id === botao.dataset.id);
  if (!evento) return;
  const [ano, mes] = evento.data.split('-').map(Number);
  calAno = ano;
  calMes = mes - 1;
  selecionarDia(evento.data);
  abrirModalEvento(evento.id);
});

function renderCalendario() {
  const titulo = document.getElementById('calMonthYear');
  const grid   = document.getElementById('calGrid');
  titulo.textContent = `${MESES_PT[calMes]} ${calAno}`;

  const hoje    = new Date();
  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}-${String(hoje.getDate()).padStart(2,'0')}`;

  const primeiroDia     = new Date(calAno, calMes, 1).getDay();
  const diasNoMes       = new Date(calAno, calMes + 1, 0).getDate();
  const diasMesAnterior = new Date(calAno, calMes, 0).getDate();
  const cells = [];

  for (let i = primeiroDia - 1; i >= 0; i--) {
    const d = diasMesAnterior - i;
    const m = calMes === 0 ? 12 : calMes;
    const a = calMes === 0 ? calAno - 1 : calAno;
    cells.push({ dia:d, mes:m, ano:a, other:true });
  }
  for (let d = 1; d <= diasNoMes; d++) cells.push({ dia:d, mes:calMes+1, ano:calAno, other:false });
  const resto = (7 - cells.length % 7) % 7;
  for (let d = 1; d <= resto; d++) {
    const m = calMes === 11 ? 1 : calMes + 2;
    const a = calMes === 11 ? calAno + 1 : calAno;
    cells.push({ dia:d, mes:m, ano:a, other:true });
  }

  const expandido = agendaEstaExpandida();
  const alternar = document.getElementById('calAlternarExpansao');
  alternar.textContent = expandido ? 'Recolher tudo' : 'Expandir tudo';
  alternar.setAttribute('aria-expanded', String(expandido));
  grid.innerHTML = cells.map(c => {
    const iso      = `${c.ano}-${String(c.mes).padStart(2,'0')}-${String(c.dia).padStart(2,'0')}`;
    const evs      = eventosNoDia(iso);
    const isHoje   = iso === hojeIso;
    const isSel    = iso === calDataSelecionada;
    const isUrgente = evs.some(e => e.tipo === 'Prazo');
    const classes  = ['cal-day', c.other ? 'cal-day--other' : '', isHoje ? 'cal-day--today' : '',
      isSel ? 'cal-day--selected' : '', isUrgente && !c.other ? 'cal-day--has-urgent' : ''].filter(Boolean).join(' ');
    const maxEv  = 1;
    const visible = expandido ? evs : evs.slice(0, maxEv);
    const extra = evs.length - maxEv;
    const evHtml = visible.map(e =>
      `<span class="cal-ev cal-ev--${escAttr(TIPO_COR[e.tipo] || 'lembrete')}" draggable="true" data-evento-id="${escAttr(e.id)}" title="${escAttr(e.titulo || '')}">${escHtml(e.titulo || '—')}</span>`
    ).join('');
    const mais = extra > 0 ? `<button type="button" class="cal-mais" aria-controls="calGrid" aria-expanded="${expandido}" aria-label="${expandido ? 'Recolher todos os dias' : 'Expandir todos os dias'}">${expandido ? 'Recolher tudo' : '+' + extra + ' mais'}</button>` : '';
    return `<div class="${classes}${expandido ? ' cal-dia-expandido' : ''}" data-date="${iso}">
      <button type="button" class="cal-day-num" aria-label="${formatDate(iso)}">${c.dia}</button>
      <div class="cal-events">${evHtml}</div>${mais}
    </div>`;
  }).join('');

  renderResumoMes();
  renderProximos();
  renderBuscaAgenda();
  if (calDataSelecionada) renderDiaAgenda(calDataSelecionada);
}

document.getElementById('calAlternarExpansao').addEventListener('click', () => {
  alternarExpansaoAgenda();
  renderCalendario();
});

document.getElementById('calGrid').addEventListener('click', e => {
  const dia = e.target.closest('.cal-day');
  if (!dia) return;
  const alternar = e.target.closest('.cal-mais');
  if (alternar) alternarExpansaoAgenda();
  const [ano, mes] = dia.dataset.date.split('-').map(Number);
  calAno = ano;
  calMes = mes - 1;
  selecionarDia(dia.dataset.date);
  if (alternar) document.querySelector(`.cal-day[data-date="${dia.dataset.date}"] .cal-mais`)?.focus({preventScroll:true});
});

function selecionarDia(iso) {
  calDataSelecionada = iso;
  renderCalendario();
}

function renderDiaAgenda(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const date = new Date(a, m - 1, d);
  const label = `${DIAS_PT[date.getDay()]}, ${d} de ${MESES_PT[m - 1]}`;
  document.getElementById('agendaDiaLabel').textContent  = `${d} de ${MESES_PT[m-1]}`;
  document.getElementById('agendaDiaTitulo').textContent = label;
  const evs   = eventosNoDia(iso);
  const lista = document.getElementById('agendaDiaLista');
  if (!evs.length) { lista.innerHTML = `<p class="agenda-aside-empty">Nenhum evento neste dia.</p>`; return; }
  lista.innerHTML = evs.map(e => {
    const parts = (e.participantes || '').split(';').map(n => n.trim()).filter(Boolean);
    const id = escAttr(e.id);
    const partHtml = parts.length
      ? `<p class="ev-meta ev-participantes">${avatarGroup(e.participantes, 5)} ${escHtml(parts.join(', '))}</p>`
      : '';
    return `<div class="ev-item" draggable="true" data-evento-id="${id}" role="button" tabindex="0" onclick="abrirModalEvento('${id}')" onkeydown="if(event.key==='Enter')abrirModalEvento('${id}')">
      <span class="ev-dot" style="background:${corDot(e.tipo)}"></span>
      <div class="ev-info">
        <p class="ev-titulo">${escHtml(e.titulo || '—')}</p>
        <p class="ev-meta">${escHtml(`${e.hora ? e.hora + ' · ' : ''}${e.responsavel || '—'}${e.local ? ' · ' + e.local : ''}`)}</p>
        ${partHtml}
      </div>
    </div>`;
  }).join('');
}

function renderProximos() {
  const hoje   = new Date();
  const base   = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const limite = new Date(base); limite.setDate(limite.getDate() + 7);
  const proximos = _eventosFiltrados()
    .filter(e => { const d = new Date(e.data + 'T00:00:00'); return d >= base && d <= limite; })
    .sort((a, b) => a.data.localeCompare(b.data));
  const el = document.getElementById('agendaProximos');
  if (!proximos.length) { el.innerHTML = `<p class="agenda-aside-empty">Nenhum evento nos próximos 7 dias.</p>`; return; }
  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}-${String(hoje.getDate()).padStart(2,'0')}`;
  el.innerHTML = proximos.map(e => {
    const isHoje   = e.data === hojeIso;
    const [,m,d]   = e.data.split('-').map(Number);
    const label    = `${d}/${m}${e.hora ? ' · ' + e.hora : ''}`;
    const badgeCls = isHoje ? 'ev-date-badge--today' : (e.tipo === 'Prazo' ? 'ev-date-badge--urgent' : '');
    const parts = (e.participantes || '').split(';').map(n => n.trim()).filter(Boolean);
    const partMeta = parts.length ? ` · ${parts.length} participante${parts.length > 1 ? 's' : ''}` : '';
    const id = escAttr(e.id);
    return `<div class="ev-item" draggable="true" data-evento-id="${id}" role="button" tabindex="0" onclick="abrirModalEvento('${id}')" onkeydown="if(event.key==='Enter')abrirModalEvento('${id}')">
      <span class="ev-dot" style="background:${corDot(e.tipo)}"></span>
      <div class="ev-info">
        <p class="ev-titulo">${escHtml(e.titulo || '—')}</p>
        <p class="ev-meta">${escHtml(`${e.responsavel || '—'}${partMeta}`)}</p>
      </div>
      <span class="ev-date-badge ${escAttr(badgeCls)}">${escHtml(label)}</span>
    </div>`;
  }).join('');
}

function renderResumoMes() {
  const contagem = eventosPorTipoNoMes(calAno, calMes);
  const total    = Object.values(contagem).reduce((a, b) => a + b, 0) || 1;
  const ordem    = ['Prazo','Audiência','Reunião','Diligência','Lembrete'];
  const cores    = { Prazo:'#e74d3c', 'Audiência':'#1890d8', Reunião:'#1d8b60', Diligência:'#e07a17', Lembrete:'#aaa' };
  document.getElementById('agendaResumo').innerHTML = ordem
    .filter(t => contagem[t])
    .map(t => {
      const pct = Math.round((contagem[t] / total) * 100);
      return `<div class="bar-item">
        <div class="bar-label"><span>${t}</span><span>${contagem[t]} evento${contagem[t] > 1 ? 's' : ''}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${cores[t]}"></div></div>
      </div>`;
    }).join('') || `<p class="agenda-aside-empty">Nenhum evento este mês.</p>`;
}

function corDot(tipo) {
  return { Prazo:'#e74d3c', 'Audiência':'#1890d8', Reunião:'#1d8b60', Diligência:'#e07a17', Lembrete:'#aaa' }[tipo] || '#aaa';
}

// ── Abre modal de evento ───────────────────────────────────────────────
function abrirModalEvento(id) {
  const evento = id ? agendaEventos.find(e => e.id === id) : null;
  if (id && !evento) return toast('Compromisso indisponível. Atualize a agenda.', 'error');
  const form = document.getElementById('eventoForm');
  if (!document.getElementById('evId')) {
    form.insertAdjacentHTML('afterbegin', '<input type="hidden" id="evId">');
  }
  document.querySelector('#modalEvento .modal-head h3').textContent = evento ? 'Editar evento' : 'Novo evento';
  document.getElementById('evId').value = evento?.id || '';

  // Popula responsável dinamicamente com usuários da empresa
  const sel = document.getElementById('evResponsavel');
  const meuNome = state.meuPerfil?.nome || '';
  sel.innerHTML = state.usuarios.map(u =>
    `<option value="${escAttr(u.nome)}"${u.nome === meuNome ? ' selected' : ''}>${escHtml(u.nome)}</option>`
  ).join('');

  // Popula participantes picker
  popularRespPicker('evParticipantesPicker', evento?.participantes || '', state.usuarios, '＋ Adicionar participante');

  document.getElementById('evTitulo').value = evento?.titulo || '';
  document.getElementById('evData').value = evento?.data || calDataSelecionada || '';
  document.getElementById('evHora').value = evento?.hora || '';
  document.getElementById('evTipo').value = evento?.tipo || 'Reunião';
  document.getElementById('evResponsavel').value = evento?.responsavel || meuNome || '';
  document.getElementById('evLocal').value = evento?.local || '';
  const btnExcluir = document.getElementById('btnExcluirEvento');
  if (btnExcluir) btnExcluir.style.display = evento ? '' : 'none';
  document.getElementById('modalEvento').classList.add('open');
  prepararOutlookEvento(evento?.id || '');
}

// ── Navegação ──────────────────────────────────────────────────────────
document.getElementById('calPrev').addEventListener('click', () => {
  calMes--; if (calMes < 0) { calMes = 11; calAno--; } renderCalendario();
});
document.getElementById('calNext').addEventListener('click', () => {
  calMes++; if (calMes > 11) { calMes = 0; calAno++; } renderCalendario();
});
document.getElementById('calHoje').addEventListener('click', () => {
  const h = new Date(); calAno = h.getFullYear(); calMes = h.getMonth();
  const iso = `${calAno}-${String(calMes+1).padStart(2,'0')}-${String(h.getDate()).padStart(2,'0')}`;
  selecionarDia(iso);
});

document.getElementById('btnNovoEvento').addEventListener('click', () => abrirModalEvento(null));

['modalClose','modalCancelar'].forEach(id => {
  document.getElementById(id).addEventListener('click', () => {
    document.getElementById('modalEvento').classList.remove('open');
  });
});
document.getElementById('modalEvento').addEventListener('click', e => {
  if (e.target === e.currentTarget) e.currentTarget.classList.remove('open');
});

async function excluirEventoAtual() {
  const id = document.getElementById('evId')?.value || '';
  if (!id) return;
  const evento = agendaEventos.find(e => e.id === id);
  const titulo = evento?.titulo || 'este compromisso';
  if (!confirm(`Excluir "${titulo}" da agenda do Legal Hub? Se foi enviado ao Outlook, ele será mantido lá.`)) return;

  const btn = document.getElementById('btnExcluirEvento');
  if (btn) { btn.disabled = true; btn.textContent = 'Excluindo…'; }
  try {
    const { error } = await db.from('agenda_eventos')
      .delete()
      .eq('id', id)
      .eq('empresa_id', state.empresaId);
    if (error) { toast('Erro ao excluir: ' + error.message, 'error'); return; }

    const idx = agendaEventos.findIndex(e => e.id === id);
    if (idx >= 0) agendaEventos.splice(idx, 1);
    document.getElementById('modalEvento').classList.remove('open');
    renderCalendario();
    toast('Compromisso excluído.');
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Excluir'; }
  }
}

document.getElementById('btnExcluirEvento')?.addEventListener('click', excluirEventoAtual);

// ── Toggle Todos / Minha agenda ────────────────────────────────────────
function aplicarEscopoAgenda(filtro) {
  agendaFiltro = filtro;
  document.querySelectorAll('#agendaFiltroToggle .toggle-btn').forEach(b => {
    b.classList.toggle('is-active', b.dataset.filtro === filtro);
  });
}

document.getElementById('agendaFiltroToggle').addEventListener('click', e => {
  const btn = e.target.closest('.toggle-btn');
  if (!btn) return;
  aplicarEscopoAgenda(btn.dataset.filtro);
  renderCalendario();
});

// ── Salvar evento ──────────────────────────────────────────────────────
document.getElementById('eventoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    if (!state.empresaId) { toast('Sessão não iniciada. Recarregue a página.', 'error'); return; }
    const participantes = getSelectedResps('evParticipantesPicker');
    const eventoId = document.getElementById('evId')?.value || '';
    const novo = {
      id:           eventoId || uid(),
      empresa_id:   state.empresaId,
      data:         document.getElementById('evData').value,
      titulo:       document.getElementById('evTitulo').value.trim(),
      tipo:         document.getElementById('evTipo').value,
      hora:         document.getElementById('evHora').value || null,
      responsavel:  document.getElementById('evResponsavel').value,
      local:        document.getElementById('evLocal').value.trim() || null,
      participantes: participantes || null,
    };
    const payload = novo;
    const saveReq = eventoId
      ? db.from('agenda_eventos').update(payload).eq('id', eventoId).eq('empresa_id', state.empresaId)
      : db.from('agenda_eventos').insert(payload);
    const tOut    = new Promise((_, r) => setTimeout(() => r(new Error('Sem resposta do banco em 12s. Verifique as políticas RLS.')), 12000));
    const { error, data: saved } = await Promise.race([saveReq.select().single(), tOut]);
    if (error) {
      toast('Erro: ' + error.message, 'error');
      return;
    }
    if (saved.outlook_deleted_at) {
      const existing = agendaEventos.findIndex(evento => evento.id === saved.id);
      if (existing >= 0) agendaEventos.splice(existing, 1);
      document.getElementById('modalEvento').classList.remove('open');
      renderCalendario();
      toast('Este compromisso foi excluído no Outlook. A alteração foi preservada no histórico; nenhum evento foi recriado.', 'error');
      return;
    }
    const atualizado = { ...saved, hora: saved.hora || '', local: saved.local || '', participantes: saved.participantes || '' };
    // Persist the ID before any Outlook request: retry must update the same native event.
    document.getElementById('evId').value = atualizado.id;
    const idx = agendaEventos.findIndex(e => e.id === atualizado.id);
    if (idx >= 0) agendaEventos[idx] = atualizado;
    else agendaEventos.push(atualizado);
    agendaEventos.sort((a, b) => a.data.localeCompare(b.data));
    renderCalendario();
    if (document.getElementById('evOutlookSend').checked) {
      try {
        const result = await enviarEventoOutlook(atualizado.id);
        toast(result.created ? 'Evento salvo e confirmado no Outlook.' : 'Evento salvo e atualizado no Outlook.');
      } catch (err) {
        toast('Evento salvo no Legal Hub. ' + err.message, 'error');
        return; // Keep modal + ID for a safe, explicit retry.
      }
    } else toast(eventoId ? 'Evento atualizado no Legal Hub.' : 'Evento salvo no Legal Hub.');
    document.getElementById('modalEvento').classList.remove('open');
    e.target.reset();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar evento';
  }
});

// ──────────────────────────────────────────────────────────────────────
// INIT AGENDA
// ──────────────────────────────────────────────────────────────────────
// renderPipeline() removido — é chamado por nav.js quando a aba Pipeline é aberta
renderCalendario();

const _h   = new Date();
const _iso = `${_h.getFullYear()}-${String(_h.getMonth()+1).padStart(2,'0')}-${String(_h.getDate()).padStart(2,'0')}`;
selecionarDia(_iso);
