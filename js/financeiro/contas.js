// ── Modal Conta a Pagar ───────────────────────────────────────────────

function abrirModalContaPagar(id) {
  const c = id ? (state.contasPagar || []).find(x => x.id === id) : null;
  if (id && !c) return toast('Conta indisponível. Atualize a lista.', 'error');
  document.getElementById('contId').value          = c?.id || '';
  document.getElementById('contDescricao').value   = c?.descricao || '';
  document.getElementById('contTipo').value        = c?.tipo || '';
  setarValorMoeda(document.getElementById('contValor'), c?.valor || '');
  document.getElementById('contVencimento').value  = c?.vencimento || '';
  document.getElementById('contRecorrencia').value = c?.recorrencia || 'nenhuma';
  document.getElementById('contParcelas').value    = c?.parcelaTotal || '';
  togglePeriodoRecorrencia('cont');
  document.getElementById('contObservacoes').value = c?.observacoes || '';

  document.getElementById('modalContaTitulo').textContent = c ? 'Editar Conta a Pagar' : 'Nova Conta a Pagar';
  document.getElementById('modalContaPagar').classList.add('open');
}

function fecharModalContaPagar() {
  document.getElementById('modalContaPagar').classList.remove('open');
  document.getElementById('formContaPagar').reset();
  document.getElementById('contPeriodoWrap').style.display = 'none';
}

document.getElementById('formContaPagar').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarConta');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    const id = document.getElementById('contId').value;
    const existente = id ? (state.contasPagar || []).find(x => x.id === id) : null;
    const recorrencia = document.getElementById('contRecorrencia').value || 'nenhuma';
    const parcelaTotal = _totalParcelas(recorrencia, document.getElementById('contParcelas').value);
    const parcelasExcluidas = (existente?.parcelasExcluidas || [])
      .filter(num => parcelaTotal && num <= parcelaTotal);
    const obj = {
      id:              id || uid(),
      empresa_id:      state.empresaId,
      descricao:       document.getElementById('contDescricao').value.trim(),
      tipo:            document.getElementById('contTipo').value || null,
      valor:           lerValorMoeda(document.getElementById('contValor')) || 0,
      data_vencimento: document.getElementById('contVencimento').value || null,
      recorrencia,
      parcela_total:   parcelaTotal,
      parcela_num:     existente?.parcelaNum || (parcelaTotal ? 1 : null),
      grupo_id:        existente?.grupoId || null,
      observacoes:     juntarObservacoesParcelasExcluidasFinanceiro(
        document.getElementById('contObservacoes').value.trim(),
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
    const { error } = await salvarRegistroEmpresa('contas_pagar', id ? obj : registros, id, 'Sem resposta ao salvar conta em 12s');
    if (error) { toast('Erro: ' + error.message, 'error'); return; }

    registros.map(dbParaContaPagar).forEach(nova => _stateUpsert(state.contasPagar, nova));
    fecharModalContaPagar();
    toast(id ? 'Conta atualizada!' : (registros.length > 1 ? `${registros.length} parcelas criadas!` : 'Conta criada!'));
    renderFinContasPagar(); renderFinVisaoGeral();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar';
  }
});

async function excluirContaPagar(id, forceSerie = false) {
  const conta = (state.contasPagar || []).find(x => x.id === id);
  if (!conta) {
    toast('Conta não encontrada.', 'error');
    return;
  }

  if (forceSerie || _contaTemSerie(conta)) {
    abrirModalExcluirContaPagar(id);
    return;
  }

  if (!confirm('Excluir esta conta a pagar?')) return;
  await _excluirContasPorIds([id]);
}

let _excluirContaId = null;

function abrirModalExcluirContaPagar(id) {
  const conta = (state.contasPagar || []).find(x => x.id === id);
  if (!conta) {
    toast('Conta não encontrada.', 'error');
    return;
  }

  _excluirContaId = id;
  const totalSerie = _idsContasDaSerie(conta).length;
  const resumo = document.getElementById('excluirContaResumo');
  const serie = document.getElementById('excluirContaSerieInfo');
  if (resumo) resumo.textContent = `${conta.descricao || 'Conta'} · ${formatCurrency(conta.valor)} · ${conta.vencimento ? formatDate(conta.vencimento) : 'sem vencimento'}`;
  if (serie) {
    serie.textContent = totalSerie > 1
      ? `${totalSerie} conta${totalSerie !== 1 ? 's' : ''} vinculada${totalSerie !== 1 ? 's' : ''} a esta recorrência.`
      : 'Vou buscar a recorrência pelo vínculo desta conta.';
  }
  document.getElementById('modalExcluirContaPagar').classList.add('open');
}

function fecharModalExcluirContaPagar() {
  document.getElementById('modalExcluirContaPagar').classList.remove('open');
  _excluirContaId = null;
  ['btnExcluirContaEsta', 'btnExcluirContaSerie'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = false;
  });
}

async function confirmarExcluirContaPagar(escopo) {
  const conta = (state.contasPagar || []).find(x => x.id === _excluirContaId);
  if (!conta) {
    toast('Conta não encontrada.', 'error');
    fecharModalExcluirContaPagar();
    return;
  }

  const btnEsta = document.getElementById('btnExcluirContaEsta');
  const btnSerie = document.getElementById('btnExcluirContaSerie');
  if (btnEsta) btnEsta.disabled = true;
  if (btnSerie) btnSerie.disabled = true;

  const ok = escopo === 'serie'
    ? await _excluirSerieContaPagar(conta)
    : await _excluirContasPorIds([conta.id], { registrarParcelaExcluida: true });
  if (ok) fecharModalExcluirContaPagar();
  else {
    if (btnEsta) btnEsta.disabled = false;
    if (btnSerie) btnSerie.disabled = false;
  }
}

async function _excluirSerieContaPagar(conta) {
  const ids = _idsContasDaSerie(conta);
  if (ids.length > 1) return _excluirContasPorIds(ids);

  try {
    let req = db.from('contas_pagar')
      .delete()
      .eq('empresa_id', state.empresaId)
      .eq('descricao', conta.descricao || '')
      .eq('valor', Number(conta.valor || 0))
      .eq('recorrencia', conta.recorrencia || 'nenhuma');
    req = conta.tipo ? req.eq('tipo', conta.tipo) : req.is('tipo', null);
    req = conta.parcelaTotal ? req.eq('parcela_total', conta.parcelaTotal) : req.is('parcela_total', null);
    const tOut = new Promise((_, reject) => setTimeout(() => reject(new Error('Sem resposta ao excluir recorrência em 12s')), 12000));
    const { error } = await Promise.race([req, tOut]);
    if (error) {
      toast('Erro: ' + error.message, 'error');
      return false;
    }

    const remover = (state.contasPagar || []).filter(item => _contaSemGrupoDaMesmaSerie(conta, item) || item.id === conta.id).map(item => item.id);
    remover.forEach(id => _stateRemove(state.contasPagar, id));
    toast('Recorrência excluída.');
    renderFinContasPagar(); renderFinVisaoGeral();
    return true;
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    return false;
  }
}

async function _excluirContasPorIds(ids, opts = {}) {
  const idsUnicos = [...new Set((ids || []).filter(Boolean))];
  if (!idsUnicos.length) {
    toast('Nenhuma conta selecionada para excluir.', 'error');
    return false;
  }

  try {
    const selecionadas = (state.contasPagar || []).filter(item => idsUnicos.includes(item.id));
    if (opts.registrarParcelaExcluida) {
      await _registrarParcelasExcluidasFinanceiro('contas_pagar', state.contasPagar || [], selecionadas, _mesmaSerieContaPagar);
    }

    const req = db.from('contas_pagar')
      .delete()
      .eq('empresa_id', state.empresaId)
      .in('id', idsUnicos);
    const tOut = new Promise((_, reject) => setTimeout(() => reject(new Error('Sem resposta ao excluir conta em 12s')), 12000));
    const { error } = await Promise.race([req, tOut]);
    if (error) {
      toast('Erro: ' + error.message, 'error');
      return false;
    }

    idsUnicos.forEach(id => _stateRemove(state.contasPagar, id));
    toast(idsUnicos.length > 1 ? `${idsUnicos.length} contas excluídas.` : 'Conta excluída.');
    renderFinContasPagar(); renderFinVisaoGeral();
    return true;
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    return false;
  }
}
