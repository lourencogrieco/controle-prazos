// ──────────────────────────────────────────────────────────────────────
// CRUD — PASTAS
// ──────────────────────────────────────────────────────────────────────
function gerarNumeroPasta(codigoTipo, areaId, ano) {
  const prefix = `${codigoTipo}/${ano}-`;
  const maxOrdem = state.pastas
    .filter(p => p.numero.startsWith(prefix) && p.areaId === areaId)
    .reduce((max, p) => {
      const ordem = parseInt(p.numero.slice(prefix.length)) || 0;
      return Math.max(max, ordem);
    }, 0);
  return `${prefix}${maxOrdem + 1}`;
}

function atualizarPreviewNumero() {
  const pastaId = document.getElementById('pastaId').value;
  if (pastaId) return;
  const areaId = document.getElementById('pAreaPasta').value;
  const codigo = document.getElementById('pTipoPasta').value;
  const ano    = document.getElementById('pAno').value;
  const prev   = document.getElementById('pastaNumeroValor');
  if (!codigo || !ano || !areaId) { prev.textContent = '—'; return; }
  prev.textContent = gerarNumeroPasta(codigo, areaId, ano);
}

function popularDropdownAreas() {
  const sel = document.getElementById('pAreaPasta');
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Selecionar área…</option>' +
    state.areas.map(a =>
      `<option value="${escAttr(a.id)}" ${a.id === atual ? 'selected' : ''}>${escHtml(a.nome)}</option>`
    ).join('');
}

function popularDropdownTipos() {
  const areaId = document.getElementById('pAreaPasta')?.value || '';
  const sel    = document.getElementById('pTipoPasta');
  if (!sel) return;
  const tiposFiltrados = areaId
    ? state.tiposPasta.filter(t => t.areaId === areaId)
    : state.tiposPasta;
  sel.innerHTML = (areaId ? '<option value="">Selecionar tipo…</option>' : '<option value="">Selecione a área primeiro…</option>') +
    tiposFiltrados.map(t =>
      `<option value="${escAttr(t.codigo)}">${escHtml(t.codigo)} — ${escHtml(t.nome)}</option>`
    ).join('');
  atualizarPreviewNumero();
}

function popularDropdownClientes() {
  // Atualiza o dropdown do picker de clientes mantendo os chips já selecionados
  const addSel = document.querySelector('#pastaClientePicker .resp-add-select');
  if (!addSel) return;
  const chipsEl  = document.querySelector('#pastaClientePicker .resp-chips');
  const selected = Array.from(chipsEl?.querySelectorAll('.resp-chip') || []).map(c => c.dataset.nome);
  addSel.innerHTML = '<option value="">＋ Adicionar cliente</option>' +
    state.clientes
      .filter(c => !selected.includes(c.nome))
      .map(c => `<option value="${escAttr(c.nome)}">${escHtml(c.nome)}</option>`).join('');
}

function adicionarNomeManualPastaCliente() {
  const input  = document.getElementById('pClienteManual');
  const nome   = (input?.value || '').trim().toUpperCase();
  if (!nome) return;
  const chipsEl = document.querySelector('#pastaClientePicker .resp-chips');
  if (!chipsEl) return;
  if (Array.from(chipsEl.querySelectorAll('.resp-chip')).some(c => c.dataset.nome === nome)) {
    input.value = ''; return;
  }
  chipsEl.insertAdjacentHTML('beforeend', _respChipHTML(nome));
  input.value = '';
}

function popularSelectsPastas(valores = {}) {
  const opts = '<option value="">— sem pasta vinculada —</option>' +
    state.pastas.map(p => `<option value="${escAttr(p.id)}">${escHtml(p.numero)} — ${escHtml(p.cliente)}</option>`).join('');
  ['prazoPastaSelect', 'tarefaPastaSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const valorAtual = Object.prototype.hasOwnProperty.call(valores, id) ? valores[id] : el.value;
    el.innerHTML = opts;
    if (valorAtual && state.pastas.some(p => p.id === valorAtual)) el.value = valorAtual;
  });
}

function exibirCamposDistribuicaoPasta() {
  const confirmacao = document.getElementById('pDistribuicaoConfirmada');
  const campos = document.getElementById('pDistribuicaoCampos');
  campos.hidden = !confirmacao.checked;
  campos.disabled = !confirmacao.checked || confirmacao.disabled;
}
document.getElementById('pDistribuicaoConfirmada').addEventListener('change', exibirCamposDistribuicaoPasta);

function prepararDistribuicaoPasta(pasta) {
  const confirmada = pasta?.distribuicaoInicial || window.NGPrazos?.distribuicaoDoProcesso(pasta?.processo);
  const habilitado = window.NGPrazos?.active && podeEditarRegistro();
  document.getElementById('pDistribuicaoSecao').hidden = !habilitado && !confirmada;
  const confirmar = document.getElementById('pDistribuicaoConfirmada');
  confirmar.checked = !!confirmada;
  confirmar.disabled = !habilitado || !!confirmada;
  const data = document.getElementById('pDistribuicaoData');
  data.max = _dashboardHoje();
  data.value = confirmada?.filed_on || data.max;
  document.getElementById('pDistribuicaoAdvogado').value = confirmada?.lawyer || '';
  document.getElementById('pDistribuicaoRecibo').value = confirmada?.evidence || '';
  exibirCamposDistribuicaoPasta();
}

function abrirModalNovaPasta(numero, pastaId) {
  const p = pastaId ? state.pastas.find(x => x.id === pastaId) : numero ? state.pastas.find(x => x.numero === numero) : null;
  if ((pastaId || numero) && !p) return toast('Pasta indisponível. Atualize a lista de pastas.', 'error');
  prepararDistribuicaoPasta(p);
  document.getElementById('tituloPastaModal').textContent = p ? 'Editar Pasta' : 'Nova Pasta';
  document.getElementById('pastaId').value = p?.id || '';
  document.getElementById('pAno').value    = new Date().getFullYear();

  popularDropdownAreas();

  if (p) {
    document.getElementById('pAreaPasta').value = p.areaId || '';
    popularDropdownTipos();
    document.getElementById('pTipoPasta').value = p.codigoTipo || '';
    document.getElementById('pastaNumeroValor').textContent = p.numero;
  } else {
    popularDropdownTipos();
  }

  // Picker de clientes (suporta múltiplos)
  popularRespPicker('pastaClientePicker', p?.cliente || '', state.clientes, '＋ Adicionar cliente');

  // Picker de advogados responsáveis
  popularRespPicker('pastaAdvPicker', p?.advogado || '', state.usuarios);

  if (document.getElementById('pClienteManual'))
    document.getElementById('pClienteManual').value = '';

  document.getElementById('pParteContraria').value = (p?.parteContraria !== '-') ? (p?.parteContraria || '') : '';
  const categoria = document.getElementById('pCategoria');
  categoria.value = Array.from(categoria.options).find(op =>
    op.value.toUpperCase() === (p?.tipoServico || '').toUpperCase())?.value || '';
  document.getElementById('pTipoAcao').value       = p?.servico || '';
  document.getElementById('pComarca').value        = p?.comarca || '';
  document.getElementById('pProcesso').value       = p?.processo || '';
  { const vc = document.getElementById('pValorCausa');
    if (p?.valorCausa && p.valorCausa !== 'R$ 0,00') vc.value = p.valorCausa;
    else vc.value = ''; }
  document.getElementById('pObs').value            = p?.descricao || '';
  document.getElementById('pDataAb').value         = p?.dataDistribuicao
    ? p.dataDistribuicao.split('/').reverse().join('-') : '';
  document.getElementById('modalNovaPasta').classList.add('open');
}

function fecharModalNovaPasta() {
  document.getElementById('modalNovaPasta').classList.remove('open');
  document.getElementById('novaPastaForm').reset();
  state.intimacaoParaVincularNovaPasta = null;
}

document.getElementById('btnNovaPasta').addEventListener('click', () => abrirModalNovaPasta(null));
document.getElementById('fecharNovaPasta').addEventListener('click', fecharModalNovaPasta);
document.getElementById('btnCancelarPasta').addEventListener('click', fecharModalNovaPasta);
document.getElementById('modalNovaPasta').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalNovaPasta();
});

document.getElementById('pAreaPasta').addEventListener('change', () => {
  popularDropdownTipos();
  atualizarPreviewNumero();
});
document.getElementById('pTipoPasta').addEventListener('change', atualizarPreviewNumero);
document.getElementById('pAno').addEventListener('input', atualizarPreviewNumero);

async function registrarProcessoRecursalDaIntimacao(pastaId, intimacao) {
  const processo = (intimacao?.processo || '').trim();
  const grau = typeof grauProcessoIntimacao === 'function'
    ? grauProcessoIntimacao(intimacao)
    : (intimacao?.grau || 'G1');
  const recursal = typeof isGrauRecursal === 'function'
    ? isGrauRecursal(grau)
    : ['G2', 'STJ', 'STF', 'SUP'].includes(String(grau || '').toUpperCase());

  if (!pastaId || !processo || !recursal) return null;

  const { data: existentes, error: buscaError } = await db
    .from('andamentos_processo')
    .select('id')
    .eq('empresa_id', state.empresaId)
    .eq('pasta_id', pastaId)
    .eq('numero_processo', processo)
    .eq('grau', grau)
    .eq('nome', 'Processo recursal vinculado')
    .limit(1);
  if (buscaError) throw buscaError;

  const row = {
    empresa_id: state.empresaId,
    pasta_id: pastaId,
    numero_processo: processo,
    data_hora: intimacao.dataPublicacao ? `${intimacao.dataPublicacao}T12:00:00` : new Date().toISOString(),
    nome: 'Processo recursal vinculado',
    complemento: [
      `Incluído a partir da intimação ${intimacao.id || ''}`.trim(),
      (intimacao.classe || intimacao.nomeClasse) ? `Classe: ${intimacao.classe || intimacao.nomeClasse}` : '',
      intimacao.orgao ? `Órgão: ${intimacao.orgao}` : '',
      intimacao.texto || '',
    ].filter(Boolean).join('\n'),
    codigo: null,
    is_intimacao: false,
    grau,
    tribunal: intimacao.tribunal || 'intimacoes_pje',
    sincronizado_em: new Date().toISOString(),
  };

  const existenteId = existentes?.[0]?.id;
  const { error } = existenteId
    ? await db.from('andamentos_processo').update(row).eq('id', existenteId).eq('empresa_id', state.empresaId)
    : await db.from('andamentos_processo').insert(row);
  if (error) throw error;

  const pasta = state.pastas.find(p => p.id === pastaId);
  const chave = processo.replace(/\D/g, '');
  if (pasta && chave) _pastasPorProcesso.set(chave, pasta);
  return row;
}

async function aplicarProcessoDaIntimacaoNaPasta(pastaId, intimacao) {
  const processo = (intimacao?.processo || '').trim();
  const grau = typeof grauProcessoIntimacao === 'function'
    ? grauProcessoIntimacao(intimacao)
    : (intimacao?.grau || 'G1');
  const recursal = typeof isGrauRecursal === 'function'
    ? isGrauRecursal(grau)
    : ['G2', 'STJ', 'STF', 'SUP'].includes(String(grau || '').toUpperCase());

  if (recursal) return registrarProcessoRecursalDaIntimacao(pastaId, intimacao);
  if (!pastaId || !processo) return null;

  const { data: pastaRow, error: buscaError } = await db
    .from('pastas')
    .select('numero_processo')
    .eq('empresa_id', state.empresaId)
    .eq('id', pastaId)
    .maybeSingle();
  if (buscaError) throw buscaError;

  if (pastaRow?.numero_processo) {
    const pasta = state.pastas.find(p => p.id === pastaId);
    const chave = processo.replace(/\D/g, '');
    if (pasta && chave && String(pastaRow.numero_processo || '').replace(/\D/g, '') === chave) {
      pasta.processo = pastaRow.numero_processo;
      _pastasPorProcesso.set(chave, pasta);
    }
    return null;
  }

  const { error } = await db
    .from('pastas')
    .update({ numero_processo: processo })
    .eq('empresa_id', state.empresaId)
    .eq('id', pastaId);
  if (error) throw error;

  const pasta = state.pastas.find(p => p.id === pastaId);
  const chave = processo.replace(/\D/g, '');
  if (pasta) pasta.processo = processo;
  if (pasta && chave) _pastasPorProcesso.set(chave, pasta);
  return { numero_processo: processo, grau: 'G1' };
}

function getAccessTokenLocal() {
  try {
    const projectRef = new URL(SUPA_URL).hostname.split('.')[0];
    const keys = [
      `sb-${projectRef}-auth-token`,
      ...Object.keys(localStorage).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token')),
    ];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const token = parsed?.access_token || parsed?.currentSession?.access_token;
      if (token) return token;
    }
  } catch (err) {
    console.warn('[pastas] não foi possível ler token local:', err);
  }
  return '';
}

async function getAccessTokenComTimeout() {
  const tokenLocal = getAccessTokenLocal();
  if (tokenLocal) return tokenLocal;

  const tOut = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Sessão indisponível. Recarregue a página e faça login novamente.')), 3000)
  );
  const sessionReq = db.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    return data?.session?.access_token || '';
  });
  return Promise.race([sessionReq, tOut]);
}

async function salvarPastaRest(obj, pastaId) {
  const token = await getAccessTokenComTimeout();
  if (!token) throw new Error('Sessão expirada. Faça login novamente.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  const url = pastaId
    ? `${SUPA_URL}/rest/v1/pastas?id=eq.${encodeURIComponent(pastaId)}&empresa_id=eq.${encodeURIComponent(state.empresaId)}`
    : `${SUPA_URL}/rest/v1/pastas`;
  const method = pastaId ? 'PATCH' : 'POST';

  try {
    const resp = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(obj),
    });
    if (!resp.ok) {
      let detail = '';
      try {
        const body = await resp.json();
        detail = body.code === '23505' && body.message?.includes('pastas_distribuicao_inicial_cnj')
          ? 'Este processo já tem distribuição confirmada em outra pasta.'
          : body.message || body.details || body.hint || JSON.stringify(body);
        console.error('[pastas] resposta REST ao salvar pasta:', resp.status, body);
      } catch {
        detail = await resp.text();
        console.error('[pastas] resposta REST ao salvar pasta:', resp.status, detail);
      }
      throw new Error(detail || `HTTP ${resp.status}`);
    }
    return { error: null };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Sem resposta do banco em 12s ao salvar pasta.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

document.getElementById('novaPastaForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarPasta');
  btn.disabled = true;
  btn.textContent = 'Salvando…';

  try {
    const pastaId    = document.getElementById('pastaId').value;
    const areaId     = document.getElementById('pAreaPasta').value;
    const codigoTipo = document.getElementById('pTipoPasta').value;
    const ano        = document.getElementById('pAno').value;
    const areaNome   = state.areas.find(a => a.id === areaId)?.nome || '';
    const numero     = pastaId
      ? document.getElementById('pastaNumeroValor').textContent
      : gerarNumeroPasta(codigoTipo, areaId, ano);

    // Coleta clientes: chips do picker + nome digitado manualmente
    const chipsNomes  = getSelectedResps('pastaClientePicker');
    const manualNome  = (document.getElementById('pClienteManual')?.value || '').trim().toUpperCase();
    const clienteNome = separarNomesClientes([chipsNomes, manualNome].filter(Boolean).join(';')).join(';') || null;
    if (!clienteNome) { toast('Informe ao menos um cliente.', 'error'); return; }
    const clientesCadastro = await garantirClientesCadastro(clienteNome);

    const advogado = getSelectedResps('pastaAdvPicker');
    if (!advogado) { toast('Selecione ao menos um advogado responsável.', 'error'); return; }

    // ID do cliente principal (primeiro nome informado para a pasta)
    const primeiroNome  = separarNomesClientes(clienteNome)[0];
    const clientePrinc  = clientesCadastro.find(c => normalizarNomeCliente(c.nome) === primeiroNome)
      || encontrarClientePorNome(primeiroNome);

    const uc = v => (v || '').trim().toUpperCase();
    const intimacaoPendente = state.intimacaoParaVincularNovaPasta;
    const grauIntimacaoPendente = intimacaoPendente && typeof grauProcessoIntimacao === 'function'
      ? grauProcessoIntimacao(intimacaoPendente)
      : (intimacaoPendente?.grau || 'G1');
    const processoIntimacaoPendente = (intimacaoPendente?.processo || '').trim();
    const processoInput = document.getElementById('pProcesso')?.value.trim() || '';
    const processoPasta = processoInput || (!isGrauRecursal(grauIntimacaoPendente) ? processoIntimacaoPendente : '');
    const obj = pastaParaDb({
      id:               pastaId || uid(),
      numero,
      codigoSIA:        '-',
      cliente:          clienteNome,
      parteContraria:   uc(document.getElementById('pParteContraria')?.value) || '-',
      tipoServico:      uc(document.getElementById('pCategoria')?.value),
      servico:          uc(document.getElementById('pTipoAcao')?.value),
      advogado:         advogado,
      comarca:          uc(document.getElementById('pComarca')?.value),
      processo:         processoPasta,
      valorCausa:       document.getElementById('pValorCausa')?.value.trim() || 'R$ 0,00',
      area:             areaNome,
      descricao:        document.getElementById('pObs')?.value.trim() || '',
      dataDistribuicao: document.getElementById('pDataAb')?.value || null,
      incluidoPor:      state.meuPerfil?.nome || '',
      status:           'ativo',
    });
    const confirmar = document.getElementById('pDistribuicaoConfirmada');
    if (confirmar.checked && !confirmar.disabled) {
      obj.distribuicao_inicial = {
        lawyer: document.getElementById('pDistribuicaoAdvogado').value,
        filed_on: document.getElementById('pDistribuicaoData').value,
        evidence: document.getElementById('pDistribuicaoRecibo').value.trim(),
      };
      if (!/^(?:\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})$/.test(processoPasta)) {
        toast('Informe o número CNJ da inicial para confirmar a distribuição.', 'error'); return;
      }
      const anterior = window.NGPrazos.distribuicaoDoProcesso(processoPasta);
      if (anterior && (anterior.lawyer !== obj.distribuicao_inicial.lawyer || anterior.filed_on !== obj.distribuicao_inicial.filed_on)) {
        toast('Já existe uma distribuição com outra data ou outro advogado para este processo. Confira o registro.', 'error'); return;
      }
    }
    // A edição comum não pode reativar uma pasta, mesmo se outra pessoa a arquivou.
    if (pastaId) delete obj.status;
    obj.codigo_tipo = codigoTipo ? Number(codigoTipo) : null;
    obj.area_id     = areaId || null;
    obj.cliente_id  = clientePrinc?.id || null;

    console.info('[pastas] iniciando salvamento', {
      pastaId: pastaId || obj.id,
      empresaId: obj.empresa_id,
      numero: obj.numero,
    });
    const { error } = await salvarPastaRest(obj, pastaId || null);
    if (error) { toast('Erro ao salvar: ' + error.message, 'error'); return; }

    if (obj.distribuicao_inicial) window.NGPrazos?.atualizarDistribuicoes();
    let avisoVinculoIntimacao = '';
    let vinculouIntimacao = false;
    let processoAplicado = false;
    if (intimacaoPendente?.id) {
      const { error: vinculoError } = await db.rpc('vincular_intimacao_pasta', {
        p_intimacao_id: intimacaoPendente.id,
        p_pasta_id: obj.id,
        p_grau: grauIntimacaoPendente,
      });
      if (vinculoError) {
        avisoVinculoIntimacao = 'Pasta criada, mas não foi possível vincular a intimação: ' + vinculoError.message;
      } else {
        vinculouIntimacao = true;
        const intim = state.intimacoes.find(i => mesmoIdIntimacao(i.id, intimacaoPendente.id));
        if (intim) { intim.pastaId = obj.id; intim.grau = grauIntimacaoPendente; }
        try {
          processoAplicado = !!(await aplicarProcessoDaIntimacaoNaPasta(obj.id, { ...intim, ...intimacaoPendente }));
        } catch (processoError) {
          console.warn('[pastas] falha ao aplicar processo da intimação:', processoError);
          avisoVinculoIntimacao = 'Pasta criada e intimação vinculada, mas não foi possível registrar o processo: ' + processoError.message;
        }
      }
      state.intimacaoParaVincularNovaPasta = null;
    }

    logAuditoria(pastaId ? 'editar' : 'criar', 'pastas', obj.id, `Pasta ${pastaId ? 'editada' : 'criada'}: ${numero} — ${clienteNome || '—'}`);
    fecharModalNovaPasta();
    toast(
      avisoVinculoIntimacao || (vinculouIntimacao
        ? (processoAplicado ? 'Pasta criada, intimação vinculada e processo registrado.' : 'Pasta criada e vinculada à intimação.')
        : 'Pasta salva com sucesso'),
      avisoVinculoIntimacao ? 'error' : undefined
    );
    await carregarDados();
  } catch (err) {
    console.error('[pastas] erro ao salvar pasta:', err);
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar Pasta';
  }
});

async function excluirPasta(id) {
  if (!confirm('Confirmar exclusão desta pasta?')) return;
  const p = state.pastas.find(x => x.id === id);
  const { error } = await db.from('pastas').delete()
    .eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro ao excluir: ' + error.message, 'error'); return; }
  logAuditoria('excluir', 'pastas', id, `Pasta excluída: ${p?.numero || '—'} — ${p?.cliente || '—'}`);
  toast('Pasta excluída');
  mostrarListaDePastas();
  await carregarDados();
}

// ──────────────────────────────────────────────────────────────────────
// PASTA LIST — lê state.pastas
// ──────────────────────────────────────────────────────────────────────
// Listagem e paginação: js/pastas/lista.js.

// ──────────────────────────────────────────────────────────────────────
// PASTA DETAIL
// ──────────────────────────────────────────────────────────────────────
function exibirSituacaoPasta(p) {
  const status = document.getElementById('pastaSituacaoDetalhe');
  const botao = document.getElementById('pastaArquivoBtn');
  if (!status || !botao) return;
  const arquivada = p.status === 'arquivado';
  status.textContent = situacaoDaPasta(p.status);
  status.className = 'status-pill ' + (p.status === 'ativo' ? 'status-pill--done' : 'status-pill--muted');
  botao.hidden = !['ativo', 'arquivado', 'suspenso'].includes(p.status);
  botao.textContent = arquivada ? 'Reativar pasta' : 'Arquivar pasta';
  botao.disabled = false;
  botao.onclick = () => alterarArquivoPasta(p, botao);
}

async function alterarArquivoPasta(p, botao) {
  const empresa = state.empresaId;
  const anterior = p.status;
  if (!empresa || state.currentPastaId !== p.id || botao.disabled) return;
  const reativar = anterior === 'arquivado';
  const destino = reativar ? 'ativo' : 'arquivado';
  const pergunta = reativar ? 'Reativar' : 'Arquivar';
  if (!confirm(`${pergunta} a pasta ${p.numero} — ${p.cliente}?\n\nO histórico será mantido. Prazos e tarefas não serão alterados.`)) return;
  botao.disabled = true;
  try {
    const { data, error } = await db.from('pastas').update({ status: destino })
      .eq('empresa_id', empresa).eq('id', p.id).eq('status', anterior)
      .select('*').maybeSingle();
    if (state.empresaId !== empresa) return;
    if (error) throw error;
    if (!data || data.id !== p.id || data.status !== destino) {
      throw new Error('A pasta mudou ou está indisponível. Atualize a lista e abra a pasta novamente.');
    }
    const atual = dbParaPasta(data);
    _stateUpsert(state.pastas, atual);
    _reconstruirIndicePastas();
    if (state.currentPastaId === p.id) exibirSituacaoPasta(atual);
    const mensagem = `Pasta ${atual.numero} ${reativar ? 'reativada' : 'arquivada'}`;
    logAuditoria('editar', 'pastas', p.id, mensagem);
    toast(mensagem);
    await renderPastaList();
  } catch (err) {
    if (state.empresaId === empresa) toast('Erro ao atualizar a pasta: ' + err.message, 'error');
  } finally {
    if (state.empresaId === empresa && state.currentPastaId === p.id) botao.disabled = false;
  }
}

function abrirPasta(numero, pastaId) {
  const p = state.pastas.find(x => pastaId ? x.id === pastaId : x.numero === numero);
  if (!p) return;
  window.historicoHub?.antes();

  AtendimentoPasta.limpar();
  state.currentPastaId = p.id;
  mostrarCadastroInstancias(p);

  document.getElementById('pastas-list').classList.add('hidden');
  document.getElementById('pastas-detail').classList.remove('hidden');
  document.getElementById('pastaNumeroDetalhe').textContent = p.numero;
  exibirSituacaoPasta(p);

  const d = id => document.getElementById(id);
  d('dtlClassificacaoPasta').textContent = classificacaoDaPasta(p) || '—';
  d('pastaAreaBadge').textContent      = p.area || p.tipoServico || '—';
  d('dtlCliente').textContent          = p.cliente ? p.cliente.replace(/;/g, ' · ') : '—';
  d('dtlTipoServico').textContent      = p.tipoServico || '—';
  d('dtlServico').textContent          = p.servico || '—';
  d('dtlParteContraria').textContent   = (p.parteContraria && p.parteContraria !== '-') ? p.parteContraria : '—';
  d('dtlAdvogado').textContent         = p.advogado ? p.advogado.replace(/;/g, ' · ') : '—';

  if (d('dtlDescricao'))         d('dtlDescricao').value        = p.descricao || '';
  if (d('dtlDataDistribuicao'))  d('dtlDataDistribuicao').value = p.distribuicaoInicial?.filed_on
    ? formatDate(p.distribuicaoInicial.filed_on) : p.dataDistribuicao || '';
  if (d('dtlValorCausa'))        d('dtlValorCausa').value       = p.valorCausa || '';
  if (d('dtlIncluidoPor'))       d('dtlIncluidoPor').value      = p.incluidoPor || '';
  if (d('dtlAreaResp'))          d('dtlAreaResp').innerHTML     = `<option>${escHtml(p.area || '—')}</option>`;
  if (d('dtlAdvResp'))           d('dtlAdvResp').innerHTML      = `<option>${escHtml(p.advogado || '—')}</option>`;

  document.getElementById('instanciaNumero1').textContent  = p.processo || '—';
  document.getElementById('instanciaComarca1').textContent = `Comarca: ${p.comarca || '—'}`;

  document.querySelectorAll('.pasta-tab').forEach(b => b.classList.remove('is-active'));
  document.querySelectorAll('.pasta-pane').forEach(pn => pn.classList.remove('is-active'));
  document.querySelector('.pasta-tab[data-ptab="andamentos"]').classList.add('is-active');
  document.getElementById('ptab-andamentos').classList.add('is-active');

  const btnEditar = document.getElementById('pastaEditarBtn');
  if (btnEditar) btnEditar.onclick = () => abrirModalNovaPasta(p.numero, p.id);

  carregarAndamentosCNJ(p.id);
  renderPrazosNaPasta();
  renderSolicitacoesNaPasta();
  renderTarefasNaPasta();
}

// ──────────────────────────────────────────────────────────────────────
// RENDER ESPELHO — Prazos, Solicitações e Tarefas da pasta
// ──────────────────────────────────────────────────────────────────────
function prazosDaPasta(id) {
  const painel = window.NGPrazos?.getDashboard();
  const integrados = (painel?.tasks || []).filter(t => !t.native && t.folder_id === id);
  const nativos = prazosSemEspelhoIntegrado(state.prazos.filter(p => atividadePertenceAPasta(p, id)), integrados);
  return {nativos, integrados, advogados: painel?.lawyers || {}};
}

function renderPrazosNaPasta() {
  const id = state.currentPastaId;
  if (!id) return;
  const tbody = document.getElementById('ptabPrazosBody');
  const count = document.getElementById('ptabPrazosCount');
  if (!tbody) return;
  const {nativos: lista, integrados, advogados} = prazosDaPasta(id);
  if (count) count.textContent = `${lista.length+integrados.length} prazo(s)`;
  const linhasIntegradas = integrados.map(t => `<tr>
    <td>${escHtml(t.title)}</td><td>${formatDate(t.due)}</td><td>${formatDate(t.final_due)}</td><td>${diasRestantesHtml(t.final_due)}</td>
    <td>${escHtml(t.observations || '—')}</td><td>${escHtml(t.responsibleLabel || advogados[t.lawyer] || '—')}</td>
    <td>${escHtml(t.phase)}</td><td><button class="btn-link-sm" onclick="navegarParaPrazo('${escAttr(t.id)}')">Abrir prazo</button></td></tr>`).join('');
  tbody.innerHTML = lista.length || integrados.length
    ? linhasIntegradas + lista.map(p => {
      const id = escAttr(p.id);
      return `<tr class="${rowClassPrazo(p.prazoFatal)}">
        <td>${escHtml(p.tipoPrazo)}</td>
        <td>${formatDate(p.dataInterna)}</td>
        <td>${formatDate(p.prazoFatal)}</td>
        <td>${diasRestantesHtml(p.prazoFatal)}</td>
        <td style="max-width:200px;font-size:.76rem">${escHtml(p.descricao || '—')}</td>
        <td>${avatarGroup(p.responsavel)}</td>
        <td><span class="status-pill ${statusClass(p.status)}">${escHtml(p.status)}</span></td>
        <td>${podeEditarRegistro() ? `<div class="row-actions">
          <button class="btn-icon" title="Editar" onclick="event.stopPropagation();abrirModalNovoPrazo('${id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          ${podeExcluirRegistro() ? `<button class="btn-icon btn-icon--danger" title="Excluir" onclick="event.stopPropagation();excluirPrazo('${id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6M9 6V4h6v2"/></svg>
          </button>` : ''}
        </div>` : ''}</td>
      </tr>`;
    }).join('')
    : `<tr><td colspan="8" class="tbl-empty">Nenhum prazo vinculado a esta pasta.</td></tr>`;
}

function renderSolicitacoesNaPasta() {
  SolicitacoesPasta.atualizar();
}

const camposTarefasPasta = ['pastaTarefaBusca','pastaTarefaResp','pastaTarefaTipo','pastaTarefaStatus']
  .map(id => document.getElementById(id));
let contextoTarefasPasta;
for (const campo of camposTarefasPasta) {
  campo.addEventListener(campo.type === 'search' ? 'input' : 'change', renderTarefasNaPasta);
}

function opcoesTarefasPasta(select, valores, titulo) {
  const anterior = select.value;
  const nomes = new Map();
  for (const nome of valores) if (nome) nomes.set(normalizarResponsavelTarefa(nome), nome);
  if (anterior && !nomes.has(anterior)) nomes.set(anterior, select.selectedOptions[0].textContent);
  select.replaceChildren(new Option(titulo, ''));
  for (const [chave, nome] of [...nomes].sort((a,b) => a[1].localeCompare(b[1], 'pt-BR'))) {
    select.add(new Option(nome, chave));
  }
  select.value = anterior;
}

function renderTarefasNaPasta() {
  const id = state.currentPastaId;
  const contexto = JSON.stringify([state.empresaId, state.user?.id, id]);
  if (contexto !== contextoTarefasPasta) {
    for (const campo of camposTarefasPasta) campo.value = '';
    contextoTarefasPasta = contexto;
  }
  const [busca, responsavel, tipo, status] = camposTarefasPasta;
  const itens = state.empresaId && state.user && state.pastas.some(p => p.id === id)
    ? state.tarefas.filter(t => atividadePertenceAPasta(t, id)) : [];
  opcoesTarefasPasta(responsavel, itens.flatMap(responsaveisDaTarefa), 'Todos os responsáveis');
  opcoesTarefasPasta(tipo, itens.map(t => t.tipo), 'Todos os tipos');
  const lista = filtrarListaTarefas(itens, busca.value, tipo.value, status.value,
    responsavel.value ? 'pessoa:' + responsavel.value : '');
  const pendentes  = lista.filter(t => t.status === 'Pendente');
  const andamento  = lista.filter(t => t.status === 'Em andamento');
  const concluidas = lista.filter(t => t.status === 'Concluída');
  const empty = label => `<div class="empty-state">${label}</div>`;

  const el = id => document.getElementById(id);
  if (el('ptabTarefasCount'))    el('ptabTarefasCount').textContent    = `${lista.length} tarefa${lista.length !== 1 ? 's' : ''}`;
  if (el('ptabTarefPendentes'))  el('ptabTarefPendentes').innerHTML    = pendentes.length  ? pendentes.map(tarefaCard).join('')  : empty('Nenhuma tarefa pendente.');
  if (el('ptabTarefAndamento'))  el('ptabTarefAndamento').innerHTML    = andamento.length  ? andamento.map(tarefaCard).join('')  : empty('Nenhuma em andamento.');
  if (el('ptabTarefConcluidas')) el('ptabTarefConcluidas').innerHTML   = concluidas.length ? concluidas.map(tarefaCard).join('') : empty('Nenhuma concluída.');
  if (el('ptabTarefCountPend'))  el('ptabTarefCountPend').textContent  = pendentes.length;
  if (el('ptabTarefCountAnd'))   el('ptabTarefCountAnd').textContent   = andamento.length;
  if (el('ptabTarefCountConc'))  el('ptabTarefCountConc').textContent  = concluidas.length;
  updateMobileKanbanCounts();
}

function abrirModalNovoPrazoNaPasta(pastaId = state.currentPastaId) {
  const pasta = state.pastas.find(p => p.id === pastaId);
  if (!pasta) return toast('Pasta indisponível. Atualize a lista de pastas.', 'error');
  navegarPara('atividades', {aba: 'prazos', renderizar: () => window.NGPrazos.novoPrazo(pasta)});
}

function abrirModalNovaTarefaNaPasta(pastaId = state.currentPastaId) {
  if (!state.pastas.some(p => p.id === pastaId)) return toast('Pasta indisponível. Atualize a lista de pastas.', 'error');
  abrirModalNovaTarefa(null);
  document.getElementById('tarefaPastaSelect').value = pastaId;
}

function mostrarListaDePastas() {
  window.historicoHub?.antes();
  state.currentPastaId = null;
  AtendimentoPasta.limpar();
  document.getElementById('pastas-detail').classList.add('hidden');
  document.getElementById('pastas-list').classList.remove('hidden');
}

document.getElementById('btnVoltarPastas').addEventListener('click', mostrarListaDePastas);

document.querySelectorAll('.pasta-tab[data-ptab]').forEach(btn => {
  btn.addEventListener('click', () => {
    window.historicoHub?.antes();
    document.querySelectorAll('.pasta-tab').forEach(b => b.classList.remove('is-active'));
    document.querySelectorAll('.pasta-pane').forEach(pn => pn.classList.remove('is-active'));
    btn.classList.add('is-active');
    btn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    document.getElementById(`ptab-${btn.dataset.ptab}`)?.classList.add('is-active');
    if (btn.dataset.ptab === 'atendimento') AtendimentoPasta.abrir();
    if (btn.dataset.ptab === 'documentos')    carregarDocumentos(state.currentPastaId);
    if (btn.dataset.ptab === 'prazos')        renderPrazosNaPasta();
    if (btn.dataset.ptab === 'solicitacoes')  renderSolicitacoesNaPasta();
    if (btn.dataset.ptab === 'tarefas')       { renderTarefasNaPasta(); initMobileKanbanNav(); }
  });
});

// Botão "›": ativa a última aba e só aparece quando o container tem overflow
const _tabNav = document.querySelector('.pasta-tabs');
const _tabMore = document.querySelector('.pasta-tab-more');

function _updateTabMoreVisibility() {
  if (!_tabNav || !_tabMore) return;
  _tabMore.style.display = _tabNav.scrollWidth > _tabNav.clientWidth + 2 ? '' : 'none';
}

if (_tabMore) {
  _tabMore.addEventListener('click', () => {
    const tabs = document.querySelectorAll('.pasta-tab[data-ptab]');
    tabs[tabs.length - 1]?.click();
  });
}

window.addEventListener('resize', _updateTabMoreVisibility);
_updateTabMoreVisibility();

document.getElementById('sidebarCollapseBtn').addEventListener('click', () => {
  const sidebar = document.getElementById('pastaSidebar');
  const btn     = document.getElementById('sidebarCollapseBtn');
  sidebar.classList.toggle('is-collapsed');
  btn.textContent = sidebar.classList.contains('is-collapsed') ? '›' : '‹';
});

// ── Máscara de moeda ──────────────────────────────────────────────────
{ const el = document.getElementById('pValorCausa'); if (el) formatarInputMoeda(el); }
