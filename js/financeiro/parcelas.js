const _RECORRENCIA_DIAS = { semanal: 7, quinzenal: 15 };
const _RECORRENCIA_MESES = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };

function _isoLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function _parseISODate(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function _addDaysISO(iso, dias) {
  const date = _parseISODate(iso);
  if (!date) return iso || null;
  date.setDate(date.getDate() + dias);
  return _isoLocal(date);
}

function _addMonthsISO(iso, meses) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso || null;
  const target = new Date(y, m - 1 + meses, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  return _isoLocal(target);
}

function _vencimentoParcela(dataBase, recorrencia, indice) {
  if (!dataBase || !indice) return dataBase || null;
  if (_RECORRENCIA_DIAS[recorrencia]) return _addDaysISO(dataBase, _RECORRENCIA_DIAS[recorrencia] * indice);
  if (_RECORRENCIA_MESES[recorrencia]) return _addMonthsISO(dataBase, _RECORRENCIA_MESES[recorrencia] * indice);
  return dataBase || null;
}

function _totalParcelas(recorrencia, valor) {
  const total = parseInt(valor, 10);
  if (!recorrencia || recorrencia === 'nenhuma' || !Number.isFinite(total) || total < 2) return null;
  return Math.min(total, 120);
}

function _parcelasFinanceiras(base) {
  const total = base.parcela_total || null;
  if (!total || total < 2) return [base];

  const grupoId = base.grupo_id || base.id;
  return Array.from({ length: total }, (_, i) => ({
    ...base,
    id: i === 0 ? base.id : uid(),
    grupo_id: grupoId,
    data_vencimento: _vencimentoParcela(base.data_vencimento, base.recorrencia, i),
    parcela_num: i + 1,
    parcela_total: total,
  }));
}

function _cobrancaSemGrupoDaMesmaSerie(base, item) {
  if (Number(base.parcelaTotal || 0) < 2 || !_mesmaSerieFinanceira(base, item)) return false;

  const baseNum = Number(base.parcelaNum || 0);
  const itemNum = Number(item.parcelaNum || 0);
  if (baseNum && itemNum && base.vencimento && item.vencimento) {
    return item.vencimento === _vencimentoParcela(base.vencimento, base.recorrencia, itemNum - baseNum);
  }

  return true;
}

function _idsCobrancasDaSerie(cobranca) {
  if (!cobranca) return [];
  const lista = state.cobrancas || [];
  const base = _baseDaParcelaFinanceira(lista, cobranca, _mesmaSerieFinanceira);
  const grupoId = cobranca.grupoId || base?.grupoId || base?.id;

  const idsGrupo = lista.filter(item => {
    if (item.id === cobranca.id) return true;
    if (grupoId && (item.grupoId === grupoId || item.id === grupoId)) return true;
    return false;
  }).map(item => item.id);
  if (idsGrupo.length > 1) return [...new Set(idsGrupo)];

  const ids = lista.filter(item => {
    if (item.id === cobranca.id) return true;
    if (grupoId && (item.id === grupoId || item.grupoId === grupoId)) return true;
    if (!grupoId || item.grupoId || Number(item.parcelaNum) === 1) return false;
    if (_cobrancaSemGrupoDaMesmaSerie(cobranca, item)) return true;
    return false;
  }).map(item => item.id);

  return [...new Set(ids)];
}

function _cobrancaTemSerie(cobranca) {
  if (!cobranca) return false;
  return (cobranca.recorrencia || 'nenhuma') !== 'nenhuma'
    || Number(cobranca.parcelaTotal || 0) > 1
    || Number(cobranca.parcelaNum || 0) > 1
    || !!cobranca.grupoId;
}

function _mesmaSerieContaPagar(base, item) {
  return (base.descricao || '') === (item.descricao || '')
    && (base.tipo || '') === (item.tipo || '')
    && Number(base.valor || 0) === Number(item.valor || 0)
    && (base.recorrencia || 'nenhuma') === (item.recorrencia || 'nenhuma')
    && Number(base.parcelaTotal || 0) === Number(item.parcelaTotal || 0);
}

function _contaSemGrupoDaMesmaSerie(base, item) {
  if (Number(base.parcelaTotal || 0) < 2 || !_mesmaSerieContaPagar(base, item)) return false;

  const baseNum = Number(base.parcelaNum || 0);
  const itemNum = Number(item.parcelaNum || 0);
  if (baseNum && itemNum && base.vencimento && item.vencimento) {
    return item.vencimento === _vencimentoParcela(base.vencimento, base.recorrencia, itemNum - baseNum);
  }

  return true;
}

function _idsContasDaSerie(conta) {
  if (!conta) return [];
  const lista = state.contasPagar || [];
  const base = _baseDaParcelaFinanceira(lista, conta, _mesmaSerieContaPagar);
  const grupoId = conta.grupoId || base?.grupoId || base?.id;

  const idsGrupo = lista.filter(item => {
    if (item.id === conta.id) return true;
    if (grupoId && (item.grupoId === grupoId || item.id === grupoId)) return true;
    return false;
  }).map(item => item.id);
  if (idsGrupo.length > 1) return [...new Set(idsGrupo)];

  const ids = lista.filter(item => {
    if (item.id === conta.id) return true;
    if (grupoId && (item.id === grupoId || item.grupoId === grupoId)) return true;
    if (!grupoId || item.grupoId || Number(item.parcelaNum) === 1) return false;
    if (_contaSemGrupoDaMesmaSerie(conta, item)) return true;
    return false;
  }).map(item => item.id);

  return [...new Set(ids)];
}

function _contaTemSerie(conta) {
  if (!conta) return false;
  return (conta.recorrencia || 'nenhuma') !== 'nenhuma'
    || Number(conta.parcelaTotal || 0) > 1
    || Number(conta.parcelaNum || 0) > 1
    || !!conta.grupoId;
}

let _empresaComParcelasConferidas = null;
let _syncParcelasFinanceirasEmAndamento = false;

function _mesmaSerieFinanceira(a, b) {
  return (a.clienteNome || '') === (b.clienteNome || '')
    && (a.descricao || '') === (b.descricao || '')
    && Number(a.valor || 0) === Number(b.valor || 0)
    && (a.recorrencia || 'nenhuma') === (b.recorrencia || 'nenhuma')
    && Number(a.parcelaTotal || 0) === Number(b.parcelaTotal || 0);
}

function _parcelasAusentes(lista, base) {
  const total = Number(base.parcelaTotal || 0);
  if (!base.id || !base.vencimento || total < 2 || Number(base.parcelaNum || 0) !== 1) return [];

  const grupoId = base.grupoId || base.id;
  const ignoradas = new Set((base.parcelasExcluidas || []).map(Number));
  const ausentes = [];
  for (let num = 2; num <= total; num += 1) {
    if (ignoradas.has(num)) continue;
    const vencimento = _vencimentoParcela(base.vencimento, base.recorrencia, num - 1);
    const existe = lista.some(item => {
      if (item.id === base.id) return false;
      if (item.grupoId) return item.grupoId === grupoId && Number(item.parcelaNum) === num;
      if (!_mesmaSerieFinanceira(base, item)) return false;
      if (item.vencimento !== vencimento) return false;
      return !item.parcelaNum || Number(item.parcelaNum) === num;
    });
    if (!existe) ausentes.push({ num, vencimento });
  }
  return ausentes;
}

function _rowCobrancaParcela(base, info, grupoId) {
  return {
    empresa_id:      state.empresaId,
    cliente_nome:    base.clienteNome || null,
    descricao:       base.descricao || '',
    valor:           Number(base.valor || 0),
    data_vencimento: info.vencimento,
    categoria:       base.categoria || null,
    recorrencia:     base.recorrencia || 'nenhuma',
    parcela_total:   base.parcelaTotal || null,
    parcela_num:     info.num,
    grupo_id:        grupoId,
    observacoes:     base.observacoes || null,
    status:          'pendente',
    data_pagamento:  null,
    valor_pago:      null,
  };
}

function _rowContaParcela(base, info, grupoId) {
  return {
    empresa_id:      state.empresaId,
    descricao:       base.descricao || '',
    tipo:            base.tipo || null,
    valor:           Number(base.valor || 0),
    data_vencimento: info.vencimento,
    recorrencia:     base.recorrencia || 'nenhuma',
    parcela_total:   base.parcelaTotal || null,
    parcela_num:     info.num,
    grupo_id:        grupoId,
    observacoes:     base.observacoes || null,
    status:          'pendente',
    data_pagamento:  null,
    valor_pago:      null,
  };
}

// A mesma parcela recuperada em duas sessões precisa ter a mesma chave no banco.
async function _idParcelaRecuperada(tabela, row) {
  const chave = JSON.stringify([row.empresa_id, tabela, row.grupo_id, row.parcela_num]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chave));
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

async function _completarParcelasTabela(tabela, lista, mapper, rowFactory) {
  const empresaId = state.empresaId;
  let criadas = 0;
  const novos = [];
  const atualizacoesGrupo = [];

  lista.forEach(base => {
    const ausentes = _parcelasAusentes(lista.concat(novos.map(mapper)), base);
    if (!ausentes.length) return;

    const grupoId = base.grupoId || base.id;
    if (!base.grupoId) atualizacoesGrupo.push({ id: base.id, grupo_id: grupoId });
    ausentes.forEach(info => novos.push(rowFactory(base, info, grupoId)));
  });

  if (!novos.length && !atualizacoesGrupo.length) return 0;

  for (const row of atualizacoesGrupo) {
    const { error } = await db.from(tabela)
      .update({ grupo_id: row.grupo_id })
      .eq('id', row.id)
      .eq('empresa_id', empresaId);
    if (error) throw error;
  }

  if (novos.length) {
    for (const row of novos) row.id = await _idParcelaRecuperada(tabela, row);
    if (empresaId !== state.empresaId) return 0;
    const { data, error } = await db.from(tabela)
      .upsert(novos, { onConflict: 'id', ignoreDuplicates: true }).select('*');
    if (error) throw error;
    criadas = data.length;
    data.map(mapper).forEach(item => _stateUpsert(lista, item));
  }

  lista.forEach(item => {
    const upd = atualizacoesGrupo.find(row => row.id === item.id);
    if (upd) item.grupoId = upd.grupo_id;
  });

  return criadas;
}

function _baseDaParcelaFinanceira(lista, item, mesmaSerieFn) {
  if (!item || Number(item.parcelaTotal || 0) < 2) return null;
  if (Number(item.parcelaNum || 0) === 1) return item;

  const grupoId = item.grupoId || null;
  if (grupoId) {
    const porGrupo = (lista || []).find(base =>
      base.id === grupoId || (base.grupoId === grupoId && Number(base.parcelaNum || 0) === 1)
    );
    return porGrupo || null;
  }

  const num = Number(item.parcelaNum || 0);
  const candidatas = (lista || []).filter(base =>
    base.id !== item.id
    && Number(base.parcelaNum || 0) === 1
    && mesmaSerieFn(base, item)
    && (!item.vencimento || num < 2 || _vencimentoParcela(base.vencimento, base.recorrencia, num - 1) === item.vencimento)
  );
  return candidatas.length === 1 ? candidatas[0] : null;
}

async function _registrarParcelasExcluidasFinanceiro(tabela, lista, itens, mesmaSerieFn) {
  const porBase = new Map();

  (itens || []).forEach(item => {
    const num = Number(item?.parcelaNum || 0);
    if (!item || num <= 1 || Number(item.parcelaTotal || 0) < 2) return;
    const base = _baseDaParcelaFinanceira(lista, item, mesmaSerieFn);
    if (!base || base.id === item.id) return;
    if (!porBase.has(base.id)) porBase.set(base.id, { base, nums: new Set() });
    porBase.get(base.id).nums.add(num);
  });

  for (const { base, nums } of porBase.values()) {
    const atualizadas = [...new Set([...(base.parcelasExcluidas || []), ...nums])]
      .filter(num => num <= Number(base.parcelaTotal || 0));
    const observacoes = juntarObservacoesParcelasExcluidasFinanceiro(base.observacoes, atualizadas);
    const { error } = await db.from(tabela)
      .update({ observacoes })
      .eq('id', base.id)
      .eq('empresa_id', state.empresaId);
    if (error) throw error;
    base.observacoes = limparMarcadorParcelasExcluidasFinanceiro(observacoes);
    base.parcelasExcluidas = atualizadas;
  }
}

async function sincronizarParcelasFinanceirasExistentes() {
  const empresaId = state.empresaId;
  if (!empresaId || state.origemParcelasConfirmada !== empresaId || _empresaComParcelasConferidas === empresaId || _syncParcelasFinanceirasEmAndamento) return;
  if (![...(state.cobrancas || []), ...(state.contasPagar || [])].some(item => Number(item.parcelaTotal || 0) > 1)) {
    return;
  }

  _syncParcelasFinanceirasEmAndamento = true;
  try {
    const criadasCobrancas = await _completarParcelasTabela('cobrancas', state.cobrancas || [], dbParaCobranca, _rowCobrancaParcela);
    if (state.empresaId !== empresaId || state.origemParcelasConfirmada !== empresaId) return;
    const criadasContas = await _completarParcelasTabela('contas_pagar', state.contasPagar || [], dbParaContaPagar, _rowContaParcela);
    if (state.empresaId !== empresaId) return;
    _empresaComParcelasConferidas = empresaId;
    const total = criadasCobrancas + criadasContas;
    if (total) {
      renderFinVisaoGeral();
      renderFinCobrancas();
      renderFinContasPagar();
      toast(`${total} parcela${total !== 1 ? 's' : ''} financeira${total !== 1 ? 's' : ''} completada${total !== 1 ? 's' : ''}.`);
    }
  } catch (err) {
    console.warn('Falha ao completar parcelas financeiras:', err.message);
    toast('Não consegui completar parcelas antigas: ' + err.message, 'error');
  } finally {
    _syncParcelasFinanceirasEmAndamento = false;
  }
}
