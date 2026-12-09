// ── Modal Despesa ─────────────────────────────────────────────────────

function abrirModalDespesa(id) {
  const d = id ? (state.despesas || []).find(x => x.id === id) : null;
  if (id && !d) return toast('Despesa indisponível. Atualize a lista.', 'error');
  document.getElementById('despId').value          = d?.id || '';
  document.getElementById('despDescricao').value   = d?.descricao || '';
  document.getElementById('despClienteNome').value = d?.clienteNome || '';
  setarValorMoeda(document.getElementById('despValor'), d?.valor || '');
  document.getElementById('despData').value        = d?.data || '';
  document.getElementById('despCategoria').value   = d?.categoria || '';
  document.getElementById('despObservacoes').value = d?.observacoes || '';

  // Populate clientes datalist
  const dl = document.getElementById('despClientesList');
  if (dl) dl.innerHTML = (state.clientes || []).map(c => `<option value="${escAttr(c.nome)}">`).join('');

  document.getElementById('modalDespesaTitulo').textContent = d ? 'Editar Despesa' : 'Nova Despesa Reembolsável';
  document.getElementById('modalDespesa').classList.add('open');
}

function fecharModalDespesa() {
  document.getElementById('modalDespesa').classList.remove('open');
  document.getElementById('formDespesa').reset();
}

document.getElementById('formDespesa').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarDespesa');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    const id = document.getElementById('despId').value;
    const existente = id ? (state.despesas || []).find(x => x.id === id) : null;
    const clienteNome = normalizarNomeCliente(document.getElementById('despClienteNome').value);
    if (clienteNome) await garantirClienteCadastro(clienteNome);
    const obj = {
      id:          id || uid(),
      empresa_id:  state.empresaId,
      cliente_nome: clienteNome || null,
      descricao:   document.getElementById('despDescricao').value.trim(),
      valor:       lerValorMoeda(document.getElementById('despValor')) || 0,
      data:        document.getElementById('despData').value || null,
      categoria:   document.getElementById('despCategoria').value || null,
      observacoes: document.getElementById('despObservacoes').value.trim() || null,
      status:      existente?.status || 'pendente',
    };
    if (!id) delete obj.status;

    const { error } = await salvarRegistroEmpresa('despesas', obj, id, 'Sem resposta ao salvar despesa em 12s');
    if (error) { toast('Erro: ' + error.message, 'error'); return; }

    const nova = dbParaDespesa(obj);
    _stateUpsert(state.despesas, nova);
    fecharModalDespesa();
    toast(id ? 'Despesa atualizada!' : 'Despesa criada!');
    renderFinDespesas(); renderFinVisaoGeral();
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar';
  }
});

async function excluirDespesa(id) {
  if (!confirm('Excluir esta despesa?')) return;
  const { error } = await db.from('despesas')
    .delete()
    .eq('id', id)
    .eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  _stateRemove(state.despesas, id);
  toast('Despesa excluída.');
  renderFinDespesas(); renderFinVisaoGeral();
}

// ── Dar Baixa ─────────────────────────────────────────────────────────

function abrirDarBaixa(id, tipo) {
  document.getElementById('baixaId').value   = id;
  document.getElementById('baixaTipo').value = tipo;
  document.getElementById('baixaData').value = new Date().toISOString().slice(0, 10);

  const baixaValorEl = document.getElementById('baixaValor');
  baixaValorEl.value = '';

  // Pre-fill valor original
  let item = null;
  if (tipo === 'cob')  item = (state.cobrancas || []).find(x => x.id === id);
  if (tipo === 'cont') item = (state.contasPagar || []).find(x => x.id === id);
  if (tipo === 'desp') item = (state.despesas || []).find(x => x.id === id);
  if (item) setarValorMoeda(baixaValorEl, item.valor);

  document.getElementById('modalDarBaixa').classList.add('open');
}

document.getElementById('formDarBaixa').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnConfirmarBaixa');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    const id    = document.getElementById('baixaId').value;
    const tipo  = document.getElementById('baixaTipo').value;
    const data  = document.getElementById('baixaData').value;
    const valor = lerValorMoeda(document.getElementById('baixaValor'));

    let tabela, novoStatus;
    if (tipo === 'cob')  { tabela = 'cobrancas';    novoStatus = 'pago'; }
    if (tipo === 'cont') { tabela = 'contas_pagar';  novoStatus = 'pago'; }
    if (tipo === 'desp') { tabela = 'despesas';       novoStatus = 'reembolsado'; }
    if (!id || !tabela || !data) {
      toast('Preencha os dados do pagamento antes de salvar.', 'error');
      return;
    }

    let item = null;
    if (tipo === 'cob')  item = (state.cobrancas || []).find(x => x.id === id);
    if (tipo === 'cont') item = (state.contasPagar || []).find(x => x.id === id);
    if (tipo === 'desp') item = (state.despesas || []).find(x => x.id === id);

    const upd = { status: novoStatus };
    if (tipo !== 'desp') {
      upd.data_pagamento = data;
      upd.valor_pago = valor || item?.valor || null;
    }

    const { error } = await salvarRegistroEmpresa(tabela, upd, id, 'Sem resposta ao registrar pagamento em 12s');
    if (error) { toast('Erro: ' + error.message, 'error'); return; }

    document.getElementById('modalDarBaixa').classList.remove('open');
    document.getElementById('formDarBaixa').reset();
    toast('Baixa registrada!');

    // Update state locally
    if (item) {
      item.status = novoStatus;
      item.dataPagamento = data;
      if (tipo !== 'desp') item.valorPago = upd.valor_pago || 0;
    }

    if (tipo === 'cob')  { renderFinCobrancas(); }
    if (tipo === 'cont') { renderFinContasPagar(); }
    if (tipo === 'desp') { renderFinDespesas(); }
    renderFinVisaoGeral();

    if (tipo === 'desp' && confirm('Deseja gerar o recibo?')) {
      if (item) gerarRecibo(item, tipo);
    }
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Confirmar baixa';
  }
});

async function desfazerBaixa(id, tipo) {
  if (!confirm('Desfazer este pagamento?')) return;

  let tabela;
  if (tipo === 'cob') tabela = 'cobrancas';
  if (tipo === 'cont') tabela = 'contas_pagar';
  if (!tabela) return;

  const { error } = await db.from(tabela)
    .update({ status: 'pendente', data_pagamento: null, valor_pago: null })
    .eq('id', id)
    .eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }

  let item = null;
  if (tipo === 'cob') item = (state.cobrancas || []).find(x => x.id === id);
  if (tipo === 'cont') item = (state.contasPagar || []).find(x => x.id === id);
  if (item) {
    item.status = 'pendente';
    item.dataPagamento = null;
    item.valorPago = 0;
  }

  toast(tipo === 'cob' ? 'Pagamento desmarcado.' : 'Pagamento desfeito.');
  if (tipo === 'cob') renderFinCobrancas();
  if (tipo === 'cont') renderFinContasPagar();
  renderFinVisaoGeral();
}
