// ──────────────────────────────────────────────────────────────────────
// MAPPERS
// ──────────────────────────────────────────────────────────────────────
const FIN_PARCELAS_EXCLUIDAS_RE = /\s*\[\[lhub:parcelas_excluidas=([\d,\s]+)\]\]\s*/g;

function extrairParcelasExcluidasFinanceiro(observacoes) {
  const nums = [];
  String(observacoes || '').replace(FIN_PARCELAS_EXCLUIDAS_RE, (_, lista) => {
    String(lista || '').split(',').forEach(num => {
      const n = parseInt(num.trim(), 10);
      if (Number.isFinite(n) && n > 1) nums.push(n);
    });
    return '';
  });
  return [...new Set(nums)].sort((a, b) => a - b);
}

function limparMarcadorParcelasExcluidasFinanceiro(observacoes) {
  return String(observacoes || '').replace(FIN_PARCELAS_EXCLUIDAS_RE, '').trim();
}

function juntarObservacoesParcelasExcluidasFinanceiro(observacoes, parcelas) {
  const obs = limparMarcadorParcelasExcluidasFinanceiro(observacoes);
  const nums = [...new Set((parcelas || [])
    .map(n => parseInt(n, 10))
    .filter(n => Number.isFinite(n) && n > 1))]
    .sort((a, b) => a - b);
  const marcador = nums.length ? `[[lhub:parcelas_excluidas=${nums.join(',')}]]` : '';
  return [obs, marcador].filter(Boolean).join('\n') || null;
}

function dbParaPasta(row) {
  return {
    processosVinculados: row.processos_vinculados || [],
    distribuicaoInicial: row.distribuicao_inicial || null,
    id:               row.id,
    areaId:           row.area_id || null,
    numero:           row.numero,
    codigoTipo:       row.codigo_tipo ?? null,
    codigoSIA:        row.codigo_lhub || '-',
    clienteId:        row.cliente_id || null,
    cliente:          row.cliente,
    parteContraria:   row.parte_contraria || '-',
    tipoServico:      row.categoria,
    servico:          row.tipo_acao || '',
    area:             row.area || '',
    advogado:         row.responsavel || '',
    descricao:        row.observacoes || '',
    dataDistribuicao: row.data_abertura ? formatDate(row.data_abertura) : '',
    valorCausa:       row.valor_causa || 'R$ 0,00',
    incluidoPor:      row.incluido_por || '',
    processo:         row.numero_processo || '',
    comarca:          row.comarca || '',
    status:           row.status || 'ativo',
  };
}

function pastaParaDb(p) {
  return {
    id:              p.id,
    empresa_id:      state.empresaId,
    numero:          p.numero,
    codigo_lhub:     p.codigoSIA || '-',
    cliente:         p.cliente.toUpperCase(),
    parte_contraria: p.parteContraria || null,
    categoria:       p.tipoServico,
    tipo_acao:       p.servico || null,
    area:            p.area || null,
    responsavel:     p.advogado || null,
    observacoes:     p.descricao || null,
    data_abertura:   p.dataDistribuicao || null,
    valor_causa:     p.valorCausa || null,
    incluido_por:    p.incluidoPor || null,
    numero_processo: p.processo || null,
    comarca:         p.comarca || null,
    status:          p.status || 'ativo',
  };
}

function dbParaPrazo(row) {
  return {
    id:          row.id,
    pastaId:     row.pasta_id || null,
    pastaNr:     '',
    cliente:     row.cliente || '',
    processo:    '',
    comarca:     '',
    tipoPrazo:   row.tipo || '',
    prazoFatal:  row.prazo,
    dataInterna: row.data_interna || null,
    descricao:   row.descricao || '',
    intimacaoId: row.intimacao_id || null,
    prazoDataBase: row.prazo_data_base || null,
    prazoDiasUteis: row.prazo_dias_uteis || null,
    prazoRegra: row.prazo_regra || '',
    prazoCalculado: !!row.prazo_calculado,
    prazoMetadados: row.prazo_metadados || {},
    responsavel: row.responsavel || '',
    status:      row.status === 'concluido'    ? 'Concluído'
               : row.status === 'atrasado'    ? 'Atrasado'
               : row.status === 'em_andamento'? 'Em andamento'
               : row.status === 'cancelado'   ? 'Cancelado'
               : 'Pendente',
    concluidoPor: row.concluido_por || '',
    concluidoNome: row.concluido_nome || '',
    concluidoEm: row.concluido_em || '',
    codigoSIA:   '-',
  };
}

function dbParaIntimacao(row) {
  return {
    id:               row.id,
    destinatariosConferidos:Array.isArray(row.oabs_destinatarias),
    oabsDestinatarias:row.oabs_destinatarias || [],
    pastaId:          row.pasta_id_efetiva || row.pasta_id || null,
    dataPublicacao:   row.data_disponibilizacao,
    tribunal:         row.sigla_tribunal || '',
    tipoComunicacao:  row.tipo_comunicacao || 'Intimação',
    orgao:            row.nome_orgao || '',
    texto:            row.texto || '',
    processo:         row.numero_processo_mascara || row.numero_processo || '',
    link:             row.link || '',
    tipoDocumento:    row.tipo_documento || '',
    nomeClasse:       row.nome_classe || '',
    status:           row.status_lhub || (row.lida ? 'cumprida' : 'pendente'),
    arquivadaEm:      row.arquivada_em || null,
    meioCompleto:     row.meio_completo || '',
    grau:             row.grau || null,
  };
}

function dbParaArea(row) {
  return { id: row.id, nome: row.nome, ordem: row.ordem ?? 99 };
}

function dbParaTipoPasta(row) {
  return { id: row.id, codigo: row.codigo, nome: row.nome, areaId: row.area_id };
}

function dbParaCliente(row) {
  return {
    id:          row.id,
    nome:        row.nome,
    tipo:        row.tipo || 'PJ',
    cpfCnpj:     row.cpf_cnpj || '',
    email:       row.email || '',
    telefone:    row.telefone || '',
    rua:         row.rua || '',
    numero:      row.numero || '',
    complemento: row.complemento || '',
    bairro:      row.bairro || '',
    cep:         row.cep || '',
    cidade:      row.cidade || '',
    estado:      row.estado || '',
    vinculo:     row.vinculo || '',
  };
}

function dbParaTarefa(row) {
  return {
    intimacaoId: row.intimacao_id || null,
    concluidoPor: row.concluido_por || '',
    concluidoNome: row.concluido_nome || '',
    concluidoEm: row.concluido_em || '',
    id:          row.id,
    pastaId:     row.pasta_id || null,
    titulo:      row.titulo,
    tipo:        row.tipo || 'Outro',
    prioridade:  row.prioridade === 'alta'    ? 'Alta'
               : row.prioridade === 'urgente' ? 'Urgente'
               : row.prioridade === 'baixa'   ? 'Baixa'
               : 'Normal',
    descricao:   row.descricao || '',
    responsavel: row.responsavel || '',
    dataLimite:  row.prazo || null,
    status:      row.status === 'concluida'    ? 'Concluída'
               : row.status === 'em_andamento' ? 'Em andamento'
               : 'Pendente',
  };
}

function dbParaCobranca(row) {
  const observacoes = row.observacoes || '';
  return {
    id:            row.id,
    clienteId:     row.cliente_id || null,
    clienteNome:   row.cliente_nome || '',
    descricao:     row.descricao || '',
    valor:         Number(row.valor) || 0,
    vencimento:    row.data_vencimento || null,
    categoria:     row.categoria || '',
    recorrencia:   row.recorrencia || 'nenhuma',
    observacoes:   limparMarcadorParcelasExcluidasFinanceiro(observacoes),
    status:        row.status || 'pendente',
    dataPagamento: row.data_pagamento || null,
    valorPago:     Number(row.valor_pago) || 0,
    grupoId:       row.grupo_id || null,
    parcelaNum:    row.parcela_num || null,
    parcelaTotal:  row.parcela_total || null,
    parcelasExcluidas: extrairParcelasExcluidasFinanceiro(observacoes),
  };
}

function dbParaContaPagar(row) {
  const observacoes = row.observacoes || '';
  return {
    id:            row.id,
    descricao:     row.descricao || '',
    tipo:          row.tipo || '',
    valor:         Number(row.valor) || 0,
    vencimento:    row.data_vencimento || null,
    recorrencia:   row.recorrencia || 'nenhuma',
    observacoes:   limparMarcadorParcelasExcluidasFinanceiro(observacoes),
    status:        row.status || 'pendente',
    dataPagamento: row.data_pagamento || null,
    valorPago:     Number(row.valor_pago) || 0,
    grupoId:       row.grupo_id || null,
    parcelaNum:    row.parcela_num || null,
    parcelaTotal:  row.parcela_total || null,
    parcelasExcluidas: extrairParcelasExcluidasFinanceiro(observacoes),
  };
}

function dbParaDespesa(row) {
  return {
    id:          row.id,
    clienteId:   row.cliente_id || null,
    clienteNome: row.cliente_nome || '',
    descricao:   row.descricao || '',
    data:        row.data || null,
    valor:       Number(row.valor) || 0,
    categoria:   row.categoria || '',
    observacoes: row.observacoes || '',
    status:      row.status || 'pendente',
  };
}

function dbParaOportunidade(row) {
  return {
    id:           row.id,
    titulo:       row.titulo,
    lead:         row.lead || '',
    area:         row.area || '',
    tipo:         row.tipo || '',
    tese:         row.tese || '',
    valor:        Number(row.valor) || 0,
    status:       row.status || 'oportunidade',
    responsavel:  row.responsavel || '',
    observacoes:  row.observacoes || '',
    data:         row.data || null,
    motivoRecusa: row.motivo_recusa || '',
  };
}

function dbParaHonorario(row) {
  return {
    id:            row.id,
    pastaId:       row.pasta_id || null,
    descricao:     row.descricao,
    valor:         Number(row.valor) || 0,
    vencimento:    row.vencimento || null,
    status:        row.status || 'pendente',
    dataPagamento: row.data_pagamento || null,
    observacao:    row.observacao || '',
  };
}

function dbParaModeloDocumento(row) {
  return {
    id: row.id,
    nome: row.nome || '',
    categoria: row.categoria || '',
    descricao: row.descricao || '',
    conteudo: row.conteudo || '',
    createdAt: row.created_at || null,
  };
}

// ──────────────────────────────────────────────────────────────────────
// CARREGAR DADOS
// ──────────────────────────────────────────────────────────────────────
let _carregarDadosSeq = 0;

function consultarMovimentosDaPasta(empresaId, pastaId) {
  return lerPaginasPorId(() => db.from('andamentos_processo').select('*')
    .eq('pasta_id', pastaId).eq('empresa_id', empresaId), 'data_hora', true);
}

async function carregarSolicitacoesDoEscritorio(empresaId) {
  return lerPaginasPorId(() => db.from('prazos_lhub').select('*').eq('empresa_id', empresaId), 'prazo');
}

// Pagina por chave estável para abranger também históricos acima do limite da API.
async function lerPaginasPorId(criarConsulta, ordenarPor, decrescente = false) {
  const linhas = [];
  const tamanho = 500;
  let ultimoId = null;
  for (;;) {
    let consulta = criarConsulta().order('id').limit(tamanho);
    if (ultimoId !== null) consulta = consulta.gt('id', ultimoId);
    const {data, error} = await consulta;
    if (error) return {data:null, error};
    linhas.push(...data);
    if (data.length < tamanho) break;
    ultimoId = data[data.length - 1].id;
  }
  if (ordenarPor) {
    linhas.sort((a,b) => {
      const diferenca = String(a[ordenarPor] ?? '').localeCompare(String(b[ordenarPor] ?? ''));
      return decrescente ? -diferenca : diferenca;
    });
  }
  return {data:linhas, error:null};
}

async function carregarEventosAgenda(empresaId) {
  const eventos = [];
  const tamanho = 500;
  for (let inicio = 0; ; inicio += tamanho) {
    const { data, error } = await db.from('agenda_eventos').select('*').eq('empresa_id', empresaId)
      .is('outlook_deleted_at', null).order('data').order('id').range(inicio, inicio + tamanho - 1);
    if (error) return { data: null, error };
    eventos.push(...data);
    if (data.length < tamanho) return { data: eventos, error: null };
  }
}

async function carregarDados() {
  const eid = state.empresaId;
  const seq = ++_carregarDadosSeq;
  state.origemParcelasConfirmada = null;
  state.posicaoFinanceira = null;
  state.erroPosicaoFinanceira = false;

  if (eid) {
    await db.rpc('limpar_intimacoes_arquivadas', { p_dias: 14 })
      .then(({ error }) => {
        if (error) console.warn('Limpeza de intimações arquivadas indisponível:', error.message);
      });
  }

  // Chaves de cache por empresa
  const cacheKeyAreas  = `lhub_areas_${eid}`;
  const cacheKeyTipos  = `lhub_tipos_${eid}`;

  // Queries que sempre vão ao banco (dados dinâmicos)
  // Áreas e tipos vão ao banco só se cache expirou
  const cachedAreas = _cacheGet(cacheKeyAreas);
  const cachedTipos = _cacheGet(cacheKeyTipos);

  const queries = [
    lerPaginasPorId(() => db.from('pastas').select('*').eq('empresa_id', eid), 'created_at', true),
    carregarSolicitacoesDoEscritorio(eid),
    lerPaginasPorId(() => db.from('tarefas_lhub').select('*').eq('empresa_id', eid), 'created_at', true),
    cachedTipos ? Promise.resolve({ data: null }) : db.from('tipos_pasta').select('*').eq('empresa_id', eid).order('codigo'),
    lerPaginasPorId(() => db.from('clientes_lhub').select('*').eq('empresa_id', eid), 'nome'),
    cachedAreas ? Promise.resolve({ data: null }) : db.from('areas_juridicas').select('*').eq('empresa_id', eid).order('ordem'),
    lerPaginasPorId(() => db.from('intimacoes_da_caixa').select('*').eq('empresa_id', eid), 'data_disponibilizacao', true),
    db.from('pje_config').select('*').eq('empresa_id', eid).maybeSingle(),
    carregarEventosAgenda(eid),
    db.from('usuarios_empresa').select('id,user_id,nome,email,perfil,area_id').eq('empresa_id', eid).order('nome'),
    db.from('pje_sync_logs').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }).limit(20),
    lerPaginasPorId(() => db.from('andamentos_processo').select('id,numero_processo,pasta_id').eq('empresa_id', eid)),
  ];

  const [pr, pz, tf, tp, cl, ar, it, cfg, ev, us, pjeLogs, andProc] = await Promise.all(queries);
  if (seq !== _carregarDadosSeq || eid !== state.empresaId) return;

  if (pr.error) toast('Falha ao atualizar as pastas. Confira a conexão.', 'error');
  else state.pastas = pr.data.map(dbParaPasta);
  if (andProc.error) console.warn('Erro ao carregar índice de processos recursais:', andProc.error.message);
  _reconstruirIndicePastas(andProc.data);

  // Mapa de pastas por ID para enriquecer prazos (O(1) em vez de find)
  const _pastasPorId = new Map(state.pastas.map(p => [p.id, p]));
  if (pz.error) toast('Não foi possível atualizar as solicitações. Tente recarregar.', 'error');
  else state.prazos = pz.data.map(dbParaPrazo);
  state.prazos.forEach(p => {
    const pa = _pastasPorId.get(p.pastaId);
    if (pa) { p.pastaNr = pa.numero; p.processo = pa.processo; p.comarca = pa.comarca; }
  });

  if (tf.error) toast('Falha ao atualizar as tarefas. Confira a conexão.', 'error');
  else state.tarefas = tf.data.map(dbParaTarefa);

  // Tipos e áreas: usa cache se disponível, senão salva no cache
  if (cachedTipos) {
    state.tiposPasta = cachedTipos;
  } else if (tp.data) {
    state.tiposPasta = tp.data.map(dbParaTipoPasta);
    _cacheSet(cacheKeyTipos, state.tiposPasta);
  }

  if (cl.error) toast('Falha ao atualizar os clientes. Confira a conexão.', 'error');
  else state.clientes = cl.data.map(dbParaCliente);
  if (!pr.error && !cl.error) await sincronizarClientesDerivados({ pastas: state.pastas });
  if (seq !== _carregarDadosSeq || eid !== state.empresaId) return;

  if (cachedAreas) {
    state.areas = cachedAreas;
  } else if (ar.data) {
    state.areas = ar.data.map(dbParaArea);
    _cacheSet(cacheKeyAreas, state.areas);
  }
  state.erroCaixaNativa = !!it.error;
  if (it.error) toast('Não foi possível carregar as intimações do escritório.', 'error');
  else state.intimacoes = it.data.map(dbParaIntimacao);
  if (!cfg.error) state.pjeConfig = cfg.data || null;
  if (!pjeLogs.error) state.pjeSyncLogs = pjeLogs.data || [];
  if (!us.error) state.usuarios = (us.data || []);
  // Carrega eventos da agenda no array local
  if (ev.error) toast('Não foi possível atualizar a agenda. Tente recarregar a página.', 'error');
  else agendaEventos.length = 0;
  (ev.data || []).filter(e => !e.outlook_deleted_at).forEach(e => agendaEventos.push({
    id:            e.id,
    data:          e.data,
    titulo:        e.titulo,
    tipo:          e.tipo,
    hora:          e.hora || '',
    responsavel:   e.responsavel || '',
    local:         e.local || '',
    participantes: e.participantes || '',
  }));

  renderDashboard();
  renderNavBadges();
  renderPastaList();
  window.NGPrazos?.refreshNative();
  renderTarefasAba();
  renderIntimacoesAba();
  renderCalendario();
  renderFinanceiro();
  popularSelectsPastas();
  carregarDadosSecundarios(eid, seq);
  // Somente a leitura inicial completa pode servir de base para os recibos.
  return !pr.error && !it.error && !andProc.error && !pz.error;
}

async function carregarDadosSecundarios(eid, seq = _carregarDadosSeq) {
  if (!eid) return;
  try {
    const financeiro = podeAcessar('financeiro');
    const [hon, cob, ctp, dep, mod, pos] = await Promise.all([
      financeiro ? lerPaginasPorId(() => db.from('honorarios').select('*').eq('empresa_id', eid), 'vencimento') : {data:[]},
      financeiro ? lerPaginasPorId(() => db.from('cobrancas').select('*').eq('empresa_id', eid), 'data_vencimento') : {data:[]},
      financeiro ? lerPaginasPorId(() => db.from('contas_pagar').select('*').eq('empresa_id', eid), 'data_vencimento') : {data:[]},
      financeiro ? lerPaginasPorId(() => db.from('despesas').select('*').eq('empresa_id', eid), 'data', true) : {data:[]},
      db.from('modelos_documentos').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
      financeiro ? Promise.resolve().then(() => db.from('financeiro_posicoes').select('*')
        .eq('empresa_id', eid).order('corte', { ascending:false }).limit(1)).catch(error => ({error})) : {data:[]},
    ]);

    const erros = [hon.error, cob.error, ctp.error, dep.error, mod.error].filter(Boolean);
    if (erros.length) console.warn('Carga secundária incompleta:', erros.map(e => e.message).join(' | '));
    if (seq !== _carregarDadosSeq || eid !== state.empresaId) return;

    state.erroPosicaoFinanceira = !!pos.error;
    state.posicaoFinanceira = pos.data?.[0] || null;
    state.origemParcelasConfirmada = financeiro && !cob.error && !ctp.error ? eid : null;
    if (!hon.error) state.honorarios = (hon.data || []).map(dbParaHonorario);
    if (!cob.error) state.cobrancas = (cob.data || []).map(dbParaCobranca);
    if (!ctp.error) state.contasPagar = (ctp.data || []).map(dbParaContaPagar);
    if (!dep.error) state.despesas = (dep.data || []).map(dbParaDespesa);
    if (!mod.error) state.modelosDocumentos = (mod.data || []).map(dbParaModeloDocumento);
    await sincronizarClientesDerivados({
      cobrancas: cob.error ? [] : state.cobrancas,
      despesas: dep.error ? [] : state.despesas,
    });

    if (seq !== _carregarDadosSeq || eid !== state.empresaId) return;
    renderDashboard();
    renderFinanceiro();
    if (typeof renderModelosDocumentos === 'function') renderModelosDocumentos();
  } catch (err) {
    console.warn('Erro na carga secundária:', err.message);
  }
}
