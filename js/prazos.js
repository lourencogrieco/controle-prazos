function atualizarViewsPrazoAposMudanca() {
  window.NGPrazos?.refreshNative();
  renderDashboard();
  renderNavBadges();
  if (typeof renderPrazosNaPasta === 'function') renderPrazosNaPasta();
  if (typeof renderSolicitacoesNaPasta === 'function') renderSolicitacoesNaPasta();
}

// Preenche datalist de responsáveis filtrando pelo area_id da pasta
function popularResponsaveisDatalist(areaId) {
  const dl = document.getElementById('prazoResponsavelList');
  if (!dl) return;
  const lista = areaId
    ? state.usuarios.filter(u => u.area_id === areaId || !u.area_id)
    : state.usuarios;
  dl.innerHTML = lista.map(u => `<option value="${escAttr(u.nome)}"></option>`).join('');
}

// Modal completo de prazo
function abrirModalNovoPrazo(id) {
  const p = id ? state.prazos.find(x => x.id === id) : null;
  if (id && !p) return toast('Prazo indisponível. Atualize a lista.', 'error');
  document.querySelector('#modalNovoPrazo .modal-head h3').textContent = p ? 'Editar Prazo' : 'Novo Prazo';
  popularSelectsPastas({ prazoPastaSelect: p?.pastaId || '' });
  const campoId = document.getElementById('prazoId');
  campoId.value = p?.id || '';
  campoId.dataset.novoId = id || uid();
  campoId.dataset.dataInterna = p?.dataInterna || '';
  campoId.dataset.prazoFatal = p?.prazoFatal || '';
  campoId.dataset.responsavel = p?.responsavel || '';
  document.getElementById('prazoIntimacaoId').value  = p?.intimacaoId || '';
  document.getElementById('prazoPastaSelect').value  = p?.pastaId || '';
  document.getElementById('prazoCliente').value      = p?.cliente || '';
  document.getElementById('prazoTipo').value         = p?.tipoPrazo || '';
  document.getElementById('prazoFatal').value        = p?.prazoFatal || '';
  document.getElementById('prazoDiasUteis').value    = p?.prazoDiasUteis && [5, 10, 15].includes(Number(p.prazoDiasUteis))
    ? String(p.prazoDiasUteis)
    : '';
  document.getElementById('prazoStatus').value       = p?.status === 'Concluído' ? 'concluido'
    : p?.status === 'Em andamento' ? 'em_andamento'
    : p?.status === 'Atrasado' ? 'atrasado'
    : p?.status === 'Cancelado' ? 'cancelado'
    : 'pendente';
  document.getElementById('prazoDescricao').value    = p?.descricao || '';
  const fatalEl = document.getElementById('prazoFatal');
  limparPrazoCalculoDataset(fatalEl);
  if (p?.prazoCalculado) {
    fatalEl.dataset.dataBase = p.prazoDataBase || '';
    fatalEl.dataset.calculado = '1';
    fatalEl.dataset.diasUteis = String(p.prazoDiasUteis || '');
    fatalEl.dataset.regra = p.prazoRegra || '';
    fatalEl.dataset.metadados = JSON.stringify(p.prazoMetadados || {});
    fatalEl.dataset.sugerida = p.prazoFatal || '';
  }
  renderPrazoCalculoInfo(p);
  popularRespPicker('prazoRespPicker', p?.responsavel || '', state.usuarios);

  // Controle de permissão para data fatal
  const podData = podeAlterarDataPrazo();
  const podeAlterarCamposPrazo = podData || !p;
  const podeEditarDatas = !p || podeEditarDatasDoPrazo(p);
  document.getElementById('prazoInternaWrap').hidden = !p;
  document.getElementById('prazoInterna').value = p?.dataInterna || '';
  document.getElementById('prazoInterna').disabled = !p || !podeEditarDatas;
  document.getElementById('prazoFatal').disabled = !podeEditarDatas;
  document.getElementById('prazoTipo').disabled  = !podeAlterarCamposPrazo;
  document.getElementById('prazoDiasUteis').disabled = !podeAlterarCamposPrazo;
  document.getElementById('prazoAvisoPermissao').style.display = (!podeEditarDatas && p) ? '' : 'none';

  document.getElementById('modalNovoPrazo').classList.add('open');
}

function fecharModalNovoPrazo() {
  document.getElementById('modalNovoPrazo').classList.remove('open');
  document.getElementById('novoPrazoForm').reset();
  renderPrazoCalculoInfo(null);
}

document.getElementById('fecharNovoPrazo').addEventListener('click', fecharModalNovoPrazo);
document.getElementById('btnCancelarPrazo').addEventListener('click', fecharModalNovoPrazo);
document.getElementById('modalNovoPrazo').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalNovoPrazo();
});

document.getElementById('prazoPastaSelect').addEventListener('change', e => {
  const pastaId = e.target.value;
  const pasta   = state.pastas.find(p => p.id === pastaId);
  if (pasta) {
    document.getElementById('prazoCliente').value = pasta.cliente;
  }
});

function limparPrazoCalculoDataset(el) {
  if (!el) return;
  el.dataset.dataBase = '';
  el.dataset.calculado = '';
  el.dataset.diasUteis = '';
  el.dataset.regra = '';
  el.dataset.metadados = '';
  el.dataset.sugerida = '';
}

function renderPrazoCalculoInfo(prazoOuSugestao) {
  const el = document.getElementById('prazoCalculoInfo');
  if (!el) return;
  const calculado = prazoOuSugestao?.prazoCalculado || prazoOuSugestao?.calculado;
  const regra = prazoOuSugestao?.prazoRegra || prazoOuSugestao?.regra || '';
  const dataBase = prazoOuSugestao?.prazoDataBase || prazoOuSugestao?.dataBase || '';
  const dataFatalJuridica = prazoOuSugestao?.dataFatalJuridica || prazoOuSugestao?.prazoMetadados?.dataFatalJuridica || '';
  if (!calculado && !regra) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  el.innerHTML = `
    <strong>Prazo interno calculado automaticamente</strong>
    <span>${escHtml(`${regra || 'Regra não informada'}${dataBase ? ` · data-base ${formatDate(dataBase)}` : ''}${dataFatalJuridica ? ` · fatal jurídico ${formatDate(dataFatalJuridica)}` : ''}`)}</span>
  `;
}

function aplicarControleInternoPrazo(sugestao) {
  if (!sugestao?.dataFatal) return sugestao;
  const dataFatalJuridica = sugestao.dataFatal;
  const prazoInterno = window.PrazoJuridico?.diaUtilAnterior(dataFatalJuridica) || dataFatalJuridica;
  return {
    ...sugestao,
    dataFatal: prazoInterno,
    dataFatalJuridica,
    prazoInterno: true,
    antecipacaoDiasUteis: 1,
    regra: `${sugestao.regra || 'Prazo calculado'} - controle interno D-1`,
  };
}

async function calcularPrazoAuditavel(tipo, dataBase, diasUteisManual = null) {
  if (!tipo || !dataBase) return null;
  const diasUteis = Number(diasUteisManual) || null;
  try {
    if (typeof db !== 'undefined' && db?.rpc) {
      const params = {
        p_tipo: tipo,
        p_data_base: dataBase,
      };
      if (diasUteis) params.p_dias_uteis = diasUteis;
      const { data, error } = await db.rpc('calcular_prazo_juridico', params);
      if (!error && data) return aplicarControleInternoPrazo(data);
      if (error) console.warn('[prazo] fallback cálculo local:', error.message);
    }
  } catch (err) {
    console.warn('[prazo] fallback cálculo local:', err.message);
  }

  const local = diasUteis
    ? (() => {
        const dataFatal = window.PrazoJuridico?.calcularPrazo(dataBase, diasUteis);
        return dataFatal ? { dataFatal, diasUteis, regra: `${diasUteis} dias úteis` } : null;
      })()
    : window.PrazoJuridico?.sugerirPrazo({ tipo, dataBase });
  return aplicarControleInternoPrazo(local ? {
    dataFatal: local.dataFatal,
    dataBase,
    diasUteis: local.diasUteis,
    regra: local.regra,
    metodo: 'frontend_fallback',
    excluiDiaBase: true,
  } : null);
}

async function preencherPrazoSugerido() {
  const tipoEl  = document.getElementById('prazoTipo');
  const fatalEl = document.getElementById('prazoFatal');
  const descEl  = document.getElementById('prazoDescricao');
  const diasEl  = document.getElementById('prazoDiasUteis');
  const dataBase = fatalEl?.dataset?.dataBase || '';
  const sugestao = await calcularPrazoAuditavel(tipoEl?.value, dataBase, diasEl?.value || null);
  if (!sugestao) return;

  fatalEl.value = sugestao.dataFatal;
  fatalEl.dataset.calculado = '1';
  fatalEl.dataset.sugerida = sugestao.dataFatal;
  fatalEl.dataset.diasUteis = String(sugestao.diasUteis || '');
  fatalEl.dataset.regra = sugestao.regra || '';
  fatalEl.dataset.metadados = JSON.stringify(sugestao);
  renderPrazoCalculoInfo({ ...sugestao, calculado: true });
  const nota = `Prazo interno sugerido automaticamente: ${sugestao.regra} a partir da publicação/intimação${sugestao.dataFatalJuridica ? `; fatal jurídico em ${formatDate(sugestao.dataFatalJuridica)}` : ''}.`;
  if (descEl) {
    const descricaoSemNotaAntiga = descEl.value
      .split('\n')
      .filter(l => !/^(Prazo sugerido automaticamente|Prazo interno sugerido automaticamente):/.test(l.trim()))
      .join('\n')
      .trim();
    descEl.value = [descricaoSemNotaAntiga, nota].filter(Boolean).join('\n');
  }
}

document.getElementById('prazoTipo').addEventListener('change', () => { preencherPrazoSugerido(); });
document.getElementById('prazoDiasUteis')?.addEventListener('change', () => { preencherPrazoSugerido(); });
document.getElementById('prazoFatal').addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.sugerida && el.value !== el.dataset.sugerida) {
    el.dataset.calculado = '';
    renderPrazoCalculoInfo(null);
  }
});

document.getElementById('novoPrazoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarPrazo');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    if (!state.empresaId) { toast('Sessão não iniciada. Recarregue a página.', 'error'); return; }
    const campoId = document.getElementById('prazoId');
    const prazoId = campoId.value;
    const podData = podeAlterarDataPrazo();

    // Se está editando e não tem permissão, usa os valores originais do state
    const prazoOriginal = prazoId ? state.prazos.find(x => x.id === prazoId) : null;
    if (prazoId && !prazoOriginal) { toast('Reabra o prazo antes de salvar.', 'error'); return; }
    const tipo = podData
      ? document.getElementById('prazoTipo').value
      : (prazoOriginal?.tipoPrazo || document.getElementById('prazoTipo').value);
    const prazo = !prazoOriginal || podeEditarDatasDoPrazo(prazoOriginal)
      ? document.getElementById('prazoFatal').value
      : (prazoOriginal?.prazoFatal || document.getElementById('prazoFatal').value);

    if (!tipo)  { toast('Selecione o tipo de prazo.', 'error'); return; }
    if (!prazo) { toast('Informe a data fatal.', 'error'); return; }
    const fatalEl = document.getElementById('prazoFatal');
    const prazoCalculado = fatalEl.dataset.calculado === '1';

    const obj = {
      id:           prazoId || campoId.dataset.novoId,
      empresa_id:   state.empresaId,
      pasta_id:     document.getElementById('prazoPastaSelect').value || null,
      cliente:      document.getElementById('prazoCliente').value.trim() || null,
      tipo,
      prazo,
      responsavel:  getSelectedResps('prazoRespPicker') || null,
      status:       document.getElementById('prazoStatus').value || 'pendente',
      descricao:    document.getElementById('prazoDescricao').value.trim() || null,
      intimacao_id: document.getElementById('prazoIntimacaoId')?.value || null,
      prazo_data_base: prazoCalculado ? (fatalEl.dataset.dataBase || null) : null,
      prazo_dias_uteis: prazoCalculado ? (Number(fatalEl.dataset.diasUteis) || null) : null,
      prazo_regra: prazoCalculado ? (fatalEl.dataset.regra || null) : null,
      prazo_calculado: prazoCalculado,
      prazo_metadados: prazoCalculado && fatalEl.dataset.metadados
        ? JSON.parse(fatalEl.dataset.metadados)
        : {},
    };

    if (obj.intimacao_id && !obj.responsavel) { toast('Selecione o responsável pelo prazo.', 'error'); return; }
    const parametros = {
      p_id: obj.id,
      p_empresa_id: obj.empresa_id,
      p_pasta_id: obj.pasta_id,
      p_cliente: obj.cliente,
      p_tipo: obj.tipo,
      p_prazo: obj.prazo,
      p_responsavel: obj.responsavel,
      p_status: obj.status,
      p_descricao: obj.descricao,
      p_intimacao_id: obj.intimacao_id,
      p_prazo_data_base: obj.prazo_data_base,
      p_prazo_dias_uteis: obj.prazo_dias_uteis,
      p_prazo_regra: obj.prazo_regra,
      p_prazo_calculado: obj.prazo_calculado,
      p_prazo_metadados: obj.prazo_metadados,
    };
    const saveReq = prazoOriginal ? db.rpc('editar_prazo_com_datas', {
      ...parametros,
      p_data_interna: document.getElementById('prazoInterna').value || null,
      p_interna_anterior: campoId.dataset.dataInterna || null,
      p_fatal_anterior: campoId.dataset.prazoFatal,
      p_responsavel_anterior: campoId.dataset.responsavel || null,
    }) : db.rpc('salvar_prazo_lhub', parametros);
    const tOut = new Promise((_, r) => setTimeout(() => r(new Error('Sem resposta do banco em 12s. Verifique as políticas RLS.')), 12000));
    const { data, error } = await Promise.race([saveReq, tOut]);
    if (error) { toast('Erro: ' + error.message, 'error'); return; }
    const rowSalva = Array.isArray(data) ? data[0] : data;
    const novo = dbParaPrazo(rowSalva || obj); _enrichPrazo(novo);
    _stateUpsert(state.prazos, novo);
    if (obj.intimacao_id) {
      const intim = state.intimacoes.find(i => String(i.id) === String(obj.intimacao_id));
      if (intim) { intim.status = 'prazo_agendado'; intim.lida = true; }
      if (typeof renderIntimacoesAba === 'function') renderIntimacoesAba();
    }
    logAuditoria(prazoId ? 'editar' : 'criar', 'prazos_lhub', obj.id, `Prazo ${prazoId ? 'editado' : 'criado'}: ${obj.tipo} — ${obj.cliente || '—'}`);
    fecharModalNovoPrazo();
    toast('Prazo salvo!');
    atualizarViewsPrazoAposMudanca();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    console.error('[prazo] exception:', err);
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar Prazo';
  }
});

async function excluirPrazo(id) {
  if (!confirm('Confirmar exclusão deste prazo?')) return;
  const p = state.prazos.find(x => x.id === id);
  const { error } = await db.from('prazos_lhub').delete().eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  logAuditoria('excluir', 'prazos_lhub', id, `Prazo excluído: ${p?.tipoPrazo || '—'} — ${p?.cliente || '—'}`);
  _stateRemove(state.prazos, id);
  toast('Prazo excluído');
  atualizarViewsPrazoAposMudanca();
}

// ──────────────────────────────────────────────────────────────────────
// RENDER PRAZOS ABA — lê state.prazos
// ──────────────────────────────────────────────────────────────────────
function diasRestantesHtml(iso) {
  if (!iso) return '—';
  const diff = daysUntil(iso);
  if (diff < 0)   return `<span class="dias-vencido">Vencido (${Math.abs(diff)}d)</span>`;
  if (diff === 0) return `<span class="dias-urgente">Hoje!</span>`;
  if (diff <= 3)  return `<span class="dias-urgente">${diff}d</span>`;
  if (diff <= 10) return `<span class="dias-aviso">${diff}d</span>`;
  return `<span class="dias-ok">${diff}d</span>`;
}

function rowClassPrazo(iso) {
  const d = daysUntil(iso);
  if (d < 0)  return 'row-vencido';
  if (d <= 3) return 'row-urgente';
  return '';
}
