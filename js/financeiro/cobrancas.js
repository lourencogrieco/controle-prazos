// ── Modal Cobrança ────────────────────────────────────────────────────

function abrirModalCobranca(id) {
  const c = id ? (state.cobrancas || []).find(x => x.id === id) : null;
  if (id && !c) return toast('Cobrança indisponível. Atualize a lista.', 'error');
  document.getElementById('cobId').value           = c?.id || '';
  document.getElementById('cobDescricao').value    = c?.descricao || '';
  document.getElementById('cobClienteNome').value  = c?.clienteNome || '';
  setarValorMoeda(document.getElementById('cobValor'), c?.valor || '');
  document.getElementById('cobVencimento').value   = c?.vencimento || '';
  document.getElementById('cobCategoria').value    = c?.categoria || '';
  document.getElementById('cobRecorrencia').value  = c?.recorrencia || 'nenhuma';
  document.getElementById('cobParcelas').value     = c?.parcelaTotal || '';
  togglePeriodoRecorrencia('cob');
  document.getElementById('cobObservacoes').value  = c?.observacoes || '';

  // Populate clientes datalist
  const dl = document.getElementById('cobClientesList');
  if (dl) dl.innerHTML = (state.clientes || []).map(cl => `<option value="${escAttr(cl.nome)}">`).join('');

  document.getElementById('modalCobrancaTitulo').textContent = c ? 'Editar Cobrança' : 'Nova Cobrança';
  document.getElementById('modalCobranca').classList.add('open');
}

function fecharModalCobranca() {
  document.getElementById('modalCobranca').classList.remove('open');
  document.getElementById('formCobranca').reset();
  document.getElementById('cobPeriodoWrap').style.display = 'none';
}

document.getElementById('formCobranca').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarCobranca');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    const id = document.getElementById('cobId').value;
    const existente = id ? (state.cobrancas || []).find(x => x.id === id) : null;
    const recorrencia = document.getElementById('cobRecorrencia').value || 'nenhuma';
    const parcelaTotal = _totalParcelas(recorrencia, document.getElementById('cobParcelas').value);
    const clienteNome = normalizarNomeCliente(document.getElementById('cobClienteNome').value);
    if (clienteNome) await garantirClienteCadastro(clienteNome);
    const parcelasExcluidas = (existente?.parcelasExcluidas || [])
      .filter(num => parcelaTotal && num <= parcelaTotal);
    const obj = {
      id:              id || uid(),
      empresa_id:      state.empresaId,
      cliente_nome:    clienteNome || null,
      descricao:       document.getElementById('cobDescricao').value.trim(),
      valor:           lerValorMoeda(document.getElementById('cobValor')) || 0,
      data_vencimento: document.getElementById('cobVencimento').value || null,
      categoria:       document.getElementById('cobCategoria').value || null,
      recorrencia,
      parcela_total:   parcelaTotal,
      parcela_num:     existente?.parcelaNum || (parcelaTotal ? 1 : null),
      grupo_id:        existente?.grupoId || null,
      observacoes:     juntarObservacoesParcelasExcluidasFinanceiro(
        document.getElementById('cobObservacoes').value.trim(),
        parcelasExcluidas
      ),
      status:          existente?.status || 'pendente',
      data_pagamento:  existente?.dataPagamento || null,
      valor_pago:      existente?.valorPago || null,
    };
    if (!id) {
      delete obj.status;
      delete obj.data_pagamento;
      delete obj.valor_pago;
    }

    const registros = id ? [obj] : _parcelasFinanceiras(obj);
    const { error } = await salvarRegistroEmpresa('cobrancas', id ? obj : registros, id, 'Sem resposta ao salvar cobrança em 12s');
    if (error) { toast('Erro: ' + error.message, 'error'); return; }

    registros.map(dbParaCobranca).forEach(nova => _stateUpsert(state.cobrancas, nova));
    fecharModalCobranca();
    toast(id ? 'Cobrança atualizada!' : (registros.length > 1 ? `${registros.length} parcelas criadas!` : 'Cobrança criada!'));
    renderFinCobrancas(); renderFinVisaoGeral();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar';
  }
});

async function excluirCobranca(id, forceSerie = false) {
  const cobranca = (state.cobrancas || []).find(x => x.id === id);
  if (!cobranca) {
    toast('Cobrança não encontrada.', 'error');
    return;
  }

  if (forceSerie || _cobrancaTemSerie(cobranca)) {
    abrirModalExcluirCobranca(id);
    return;
  }

  if (!confirm('Excluir esta cobrança?')) return;
  await _excluirCobrancasPorIds([id]);
}

let _excluirCobrancaId = null;

function abrirModalExcluirCobranca(id) {
  const cobranca = (state.cobrancas || []).find(x => x.id === id);
  if (!cobranca) {
    toast('Cobrança não encontrada.', 'error');
    return;
  }

  _excluirCobrancaId = id;
  const totalSerie = _idsCobrancasDaSerie(cobranca).length;
  const resumo = document.getElementById('excluirCobResumo');
  const serie = document.getElementById('excluirCobSerieInfo');
  if (resumo) resumo.textContent = `${cobranca.descricao || 'Cobrança'} · ${formatCurrency(cobranca.valor)} · ${cobranca.vencimento ? formatDate(cobranca.vencimento) : 'sem vencimento'}`;
  if (serie) {
    serie.textContent = totalSerie > 1
      ? `${totalSerie} cobrança${totalSerie !== 1 ? 's' : ''} vinculada${totalSerie !== 1 ? 's' : ''} a esta recorrência.`
      : 'Vou buscar a recorrência pelo vínculo desta cobrança.';
  }
  document.getElementById('modalExcluirCobranca').classList.add('open');
}

function fecharModalExcluirCobranca() {
  document.getElementById('modalExcluirCobranca').classList.remove('open');
  _excluirCobrancaId = null;
  ['btnExcluirCobEsta', 'btnExcluirCobSerie'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = false;
  });
}

async function confirmarExcluirCobranca(escopo) {
  const cobranca = (state.cobrancas || []).find(x => x.id === _excluirCobrancaId);
  if (!cobranca) {
    toast('Cobrança não encontrada.', 'error');
    fecharModalExcluirCobranca();
    return;
  }

  const btnEsta = document.getElementById('btnExcluirCobEsta');
  const btnSerie = document.getElementById('btnExcluirCobSerie');
  if (btnEsta) btnEsta.disabled = true;
  if (btnSerie) btnSerie.disabled = true;

  const ok = escopo === 'serie'
    ? await _excluirSerieCobranca(cobranca)
    : await _excluirCobrancasPorIds([cobranca.id], { registrarParcelaExcluida: true });
  if (ok) fecharModalExcluirCobranca();
  else {
    if (btnEsta) btnEsta.disabled = false;
    if (btnSerie) btnSerie.disabled = false;
  }
}

async function _excluirSerieCobranca(cobranca) {
  const ids = _idsCobrancasDaSerie(cobranca);
  if (ids.length > 1) return _excluirCobrancasPorIds(ids);

  try {
    let req = db.from('cobrancas')
      .delete()
      .eq('empresa_id', state.empresaId)
      .eq('descricao', cobranca.descricao || '')
      .eq('valor', Number(cobranca.valor || 0))
      .eq('recorrencia', cobranca.recorrencia || 'nenhuma');
    req = cobranca.clienteNome ? req.eq('cliente_nome', cobranca.clienteNome) : req.is('cliente_nome', null);
    req = cobranca.parcelaTotal ? req.eq('parcela_total', cobranca.parcelaTotal) : req.is('parcela_total', null);
    const tOut = new Promise((_, reject) => setTimeout(() => reject(new Error('Sem resposta ao excluir recorrência em 12s')), 12000));
    const { error } = await Promise.race([req, tOut]);
    if (error) {
      toast('Erro: ' + error.message, 'error');
      return false;
    }

    const remover = (state.cobrancas || []).filter(item => _cobrancaSemGrupoDaMesmaSerie(cobranca, item) || item.id === cobranca.id).map(item => item.id);
    remover.forEach(id => _stateRemove(state.cobrancas, id));
    toast('Recorrência excluída.');
    renderFinCobrancas(); renderFinVisaoGeral();
    return true;
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    return false;
  }
}

async function _excluirCobrancasPorIds(ids, opts = {}) {
  const idsUnicos = [...new Set((ids || []).filter(Boolean))];
  if (!idsUnicos.length) {
    toast('Nenhuma cobrança selecionada para excluir.', 'error');
    return false;
  }

  try {
    const selecionadas = (state.cobrancas || []).filter(item => idsUnicos.includes(item.id));
    if (opts.registrarParcelaExcluida) {
      await _registrarParcelasExcluidasFinanceiro('cobrancas', state.cobrancas || [], selecionadas, _mesmaSerieFinanceira);
    }

    const req = db.from('cobrancas')
    .delete()
      .eq('empresa_id', state.empresaId)
      .in('id', idsUnicos);
    const tOut = new Promise((_, reject) => setTimeout(() => reject(new Error('Sem resposta ao excluir cobrança em 12s')), 12000));
    const { error } = await Promise.race([req, tOut]);
    if (error) {
      toast('Erro: ' + error.message, 'error');
      return false;
    }

    idsUnicos.forEach(id => _stateRemove(state.cobrancas, id));
    toast(idsUnicos.length > 1 ? `${idsUnicos.length} cobranças excluídas.` : 'Cobrança excluída.');
    renderFinCobrancas(); renderFinVisaoGeral();
    return true;
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    return false;
  }
}
