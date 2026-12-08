// Usa o mesmo compromisso da agenda, inclusive para itens importados.
const mudancasAgendaPendentes = new Set();

async function reagendarCompromisso(origem, destino) {
  const {id, data, empresaId} = origem;
  if (!empresaId || state.empresaId !== empresaId || !destino || data === destino || mudancasAgendaPendentes.has(id)) return;
  mudancasAgendaPendentes.add(id);
  try {
    const {data: salvo, error} = await db.from('agenda_eventos').update({data: destino})
      .eq('empresa_id', empresaId).eq('id', id).eq('data', data)
      .is('outlook_deleted_at', null).select('*').maybeSingle();
    if (state.empresaId !== empresaId) return;
    if (error) throw error;
    let registro = salvo;
    if (!salvo) {
      // Alguém moveu ou excluiu este evento enquanto estava sendo arrastado.
      const atual = await db.from('agenda_eventos').select('*').eq('empresa_id', empresaId).eq('id', id)
        .is('outlook_deleted_at', null).maybeSingle();
      if (state.empresaId !== empresaId) return;
      if (atual.error) throw atual.error;
      registro = atual.data;
    }
    if (registro) _stateUpsert(agendaEventos, registro);
    else _stateRemove(agendaEventos, id);
    if (salvo) {
      const [ano, mes] = destino.split('-').map(Number);
      calAno = ano;
      calMes = mes - 1;
      calDataSelecionada = destino;
      diaExpandidoAgenda = null;
    }
    renderCalendario();
    renderDashboard();
    toast(salvo ? 'Reagendado no Legal Hub para ' + formatDate(destino) + '.' : 'Este compromisso mudou. A agenda foi atualizada.', salvo ? undefined : 'error');
  } catch (err) {
    if (state.empresaId === empresaId) toast('Não foi possível confirmar a nova data. ' + (err.message || 'Confira a conexão.'), 'error');
  } finally {
    mudancasAgendaPendentes.delete(id);
  }
}

function habilitarReagendamentoAgenda() {
  const agenda = document.getElementById('agendaCalendarioMensal');
  const grid = document.getElementById('calGrid');
  let origem, alvo, toque, bloquearClique = false;
  function identificar(el) {
    const id = el.closest('[draggable="true"][data-evento-id]')?.dataset.eventoId;
    const evento = id && _eventosFiltrados().find(item => item.id === id);
    return evento && {id, data: evento.data, empresaId: state.empresaId};
  }
  function realcar(dia) {
    if (dia === alvo) return;
    alvo?.classList.remove('cal-alvo');
    alvo = dia;
    alvo?.classList.add('cal-alvo');
  }
  function limpar() { realcar(null); origem = null; toque = null; }
  function soltar(dia) {
    const evento = origem;
    limpar();
    if (dia && evento) void reagendarCompromisso(evento, dia.dataset.date);
  }
  agenda.addEventListener('dragstart', e => {
    origem = identificar(e.target);
    if (!origem) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', origem.id);
  });
  grid.addEventListener('dragover', e => {
    if (!origem) return;
    const dia = e.target.closest('.cal-day');
    realcar(dia);
    if (dia) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  });
  grid.addEventListener('dragleave', e => { if (!grid.contains(e.relatedTarget)) realcar(null); });
  grid.addEventListener('drop', e => {
    if (!origem) return;
    e.preventDefault();
    soltar(e.target.closest('.cal-day'));
  });
  agenda.addEventListener('dragend', limpar);

  grid.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const evento = identificar(e.target);
    if (evento) toque = {evento, id:e.pointerId, x:e.clientX, y:e.clientY};
  });
  grid.addEventListener('pointermove', e => {
    if (!toque || e.pointerId !== toque.id) return;
    if (!origem && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 8) return;
    if (!origem) {
      origem = toque.evento;
      grid.setPointerCapture(e.pointerId);
    }
    realcar(document.elementFromPoint(e.clientX, e.clientY)?.closest('#calGrid .cal-day'));
  });
  grid.addEventListener('pointerup', e => {
    if (!toque || e.pointerId !== toque.id) return;
    if (!origem) { limpar(); return; }
    bloquearClique = true;
    soltar(document.elementFromPoint(e.clientX, e.clientY)?.closest('#calGrid .cal-day'));
    setTimeout(() => { bloquearClique = false; }, 0);
  });
  grid.addEventListener('pointercancel', e => { if (toque?.id === e.pointerId) limpar(); });
  grid.addEventListener('click', e => {
    if (bloquearClique) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}

habilitarReagendamentoAgenda();
