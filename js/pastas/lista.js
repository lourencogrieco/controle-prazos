// Listagem de pastas: consulta, busca, paginação e apresentação.
// Cadastro, detalhe e vínculos permanecem em ../pastas.js.

let pastaPagAtual = 1;
let pastaLinhas   = 10;
let _pastaListSeq = 0;

// Pastas antigas podem ter o código apenas no prefixo do número.
function classificacaoDaPasta(pasta) {
  const codigo = pasta.codigoTipo ?? /^(\d+)\/\d{4}-\d+$/.exec(pasta.numero || '')?.[1];
  if (codigo == null) return '';
  const tipos = (state.tiposPasta || []).filter(tipo =>
    String(tipo.codigo) === String(codigo) && (!pasta.areaId || tipo.areaId === pasta.areaId)
  );
  return tipos.length === 1 ? `${codigo} · ${tipos[0].nome}` : `Código ${codigo}`;
}

function termosClassificacaoPasta(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/oes\b/g, 'ao').replace(/ais\b/g, 'al').replace(/([ao])s\b/g, '$1').match(/[a-z0-9]+/g) || [];
}

function condicaoCodigoPasta(codigo) {
  // Cadastros anteriores podem ter somente o número no formato código/ano-ordem.
  return `or(codigo_tipo.eq.${codigo},and(codigo_tipo.is.null,numero.match."^${codigo}/[0-9]{4}-[0-9]+$"))`;
}

function filtroClassificacaoPastas(valor, tipos) {
  if (/^\d+$/.test(valor)) return [condicaoCodigoPasta(valor)];
  const termos = termosClassificacaoPasta(valor);
  if (!termos.length) return [];
  const encontrados = tipos.filter(t => {
    const palavras = termosClassificacaoPasta(`${t.codigo} ${t.nome}`);
    return termos.every(termo => palavras.some(palavra => palavra.startsWith(termo)));
  });
  return encontrados.map(t => {
    const codigo = condicaoCodigoPasta(t.codigo);
    const area = String(t.areaId || '').replace(/["\\]/g, '\\$&');
    const areas = tipos.filter(outro => String(outro.codigo) === String(t.codigo));
    const aceitaSemArea = areas.length === 1;
    if (!area) return aceitaSemArea ? codigo : `and(${codigo},area_id.is.null)`;
    const areaIgual = `area_id.eq."${area}"`;
    return `and(${codigo},${aceitaSemArea ? `or(${areaIgual},area_id.is.null)` : areaIgual})`;
  });
}

function pastasVisiveis() {
  const busca = (document.getElementById('buscaPasta')?.value ?? '').trim().toLowerCase();
  const situacao = document.getElementById('filtroSituacaoPasta')?.value;
  return state.pastas.filter(p => (!situacao || p.status === situacao) && (!busca ||
    [p.numero, p.cliente, p.servico, p.parteContraria, p.processo].some(v => (v || '').toLowerCase().includes(busca))
  ));
}

function situacaoDaPasta(status) {
  if (status === 'arquivado') return 'Arquivada';
  if (status === 'suspenso') return 'Suspensa';
  return 'Ativa';
}

function consultaPastasFiltradas() {
  const busca = postgrestIlikeTerm(document.getElementById('buscaPasta')?.value ?? '');
  const classificacao = document.getElementById('filtroClassificacaoPasta').value.trim();
  const situacao = document.getElementById('filtroSituacaoPasta').value;
  let query = db.from('pastas')
    .select('*', { count: 'exact' })
    .eq('empresa_id', state.empresaId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (situacao) query = query.eq('status', situacao);
  if (classificacao) {
    const condicoes = filtroClassificacaoPastas(classificacao, state.tiposPasta || []);
    if (!condicoes.length) return null;
    query = query.or(condicoes.join(','));
  }

  if (busca) {
    const like = `%${busca}%`;
    query = query.or([
      `numero.ilike.${like}`,
      `cliente.ilike.${like}`,
      `tipo_acao.ilike.${like}`,
      `parte_contraria.ilike.${like}`,
      `numero_processo.ilike.${like}`,
    ].join(','));
  }

  return query;
}

async function carregarPastasPagina() {
  const query = consultaPastasFiltradas();
  if (!query) return { lista: [], total: 0 };
  const inicio = (pastaPagAtual - 1) * pastaLinhas;
  const { data, count, error } = await query.range(inicio, inicio + pastaLinhas - 1);
  if (error) throw error;
  const lista = (data || []).map(dbParaPasta);
  return { lista, total: count ?? lista.length };
}

async function renderPastaList() {
  const seq = ++_pastaListSeq;
  const empresaId = state.empresaId;
  const body = document.getElementById('tabelaPastasBody');
  if (!body) return;
  document.getElementById('classificacoesPasta').innerHTML = (state.tiposPasta || [])
    .map(t => `<option value="${escAttr(`${t.codigo} · ${t.nome}`)}"></option>`).join('');
  body.innerHTML = `<tr><td colspan="7" class="tbl-empty">Carregando pastas…</td></tr>`;

  let lista = [];
  let total = 0;
  try {
    ({ lista, total } = await carregarPastasPagina());
  } catch (err) {
    if (seq !== _pastaListSeq || empresaId !== state.empresaId) return;
    body.innerHTML = `<tr><td colspan="7" class="tbl-empty">Erro ao carregar pastas: ${escHtml(err.message)}</td></tr>`;
    return;
  }
  if (seq !== _pastaListSeq || empresaId !== state.empresaId) return;
  // A consulta pode retornar fora de ordem. Validar antes de alterar também
  // a memória usada para abrir a pasta, não apenas antes de renderizar a lista.
  lista.forEach(p => _stateUpsert(state.pastas, p));
  _reconstruirIndicePastas();

  const pages   = Math.max(1, Math.ceil(total / pastaLinhas));
  if (pastaPagAtual > pages) {
    pastaPagAtual = pages;
    renderPastaList();
    return;
  }
  const inicio  = (pastaPagAtual - 1) * pastaLinhas;

  body.innerHTML = lista.map(p => `
    <tr data-pasta="${escAttr(p.numero)}" data-pasta-id="${escAttr(p.id)}">
      <td><input type="checkbox" onclick="event.stopPropagation()"></td>
      <td><span class="pasta-link">${escHtml(p.numero)}</span><small class="pasta-classificacao">${escHtml(classificacaoDaPasta(p))}</small>
        ${p.status && p.status !== 'ativo' ? `<span class="status-pill status-pill--muted pasta-situacao">${situacaoDaPasta(p.status)}</span>` : ''}
      </td>
      <td class="pasta-client">${escHtml(p.cliente)}</td>
      <td>${escHtml(p.parteContraria)}</td>
      <td style="font-family:'IBM Plex Mono',monospace;font-size:.72rem">${escHtml(p.processo || '—')}</td>
      <td>${escHtml(p.tipoServico)}</td>
      <td>${escHtml(p.servico)}</td>
    </tr>`).join('') || `<tr><td colspan="7" class="tbl-empty">Nenhuma pasta encontrada.</td></tr>`;

  const fim = Math.min(inicio + pastaLinhas, total);
  document.getElementById('pastasPaginacaoInfo').textContent =
    `Exibindo ${total ? inicio + 1 : 0} - ${fim} de ${total} • Página`;

  const pgSel = document.getElementById('pastaPagina');
  pgSel.innerHTML = Array.from({ length: pages }, (_, i) =>
    `<option value="${i+1}" ${i+1 === pastaPagAtual ? 'selected' : ''}>${i+1}</option>`
  ).join('');
  document.getElementById('pastaTotalPaginas').textContent = `de ${pages}`;
  document.getElementById('pastaPgAnterior').disabled = pastaPagAtual <= 1;
  document.getElementById('pastaPgProxima').disabled  = pastaPagAtual >= pages;

  document.querySelectorAll('#tabelaPastasBody tr[data-pasta]').forEach(tr => {
    tr.addEventListener('click', () => abrirPasta(tr.dataset.pasta, tr.dataset.pastaId));
  });
}


document.getElementById('pastaPgAnterior').addEventListener('click', () => {
  if (pastaPagAtual > 1) { pastaPagAtual--; renderPastaList(); }
});
document.getElementById('pastaPgProxima').addEventListener('click', () => {
  pastaPagAtual++; renderPastaList();
});
document.getElementById('pastaPagina').addEventListener('change', e => {
  pastaPagAtual = Number(e.target.value); renderPastaList();
});
document.getElementById('pastaLinhasPorPagina').addEventListener('change', e => {
  pastaLinhas = Number(e.target.value); pastaPagAtual = 1; renderPastaList();
});
document.getElementById('buscaPasta').addEventListener('input', () => {
  pastaPagAtual = 1; renderPastaList();
});


document.getElementById('filtroClassificacaoPasta').addEventListener('input', () => {
  pastaPagAtual = 1; renderPastaList();
});

document.getElementById('filtroSituacaoPasta').addEventListener('change', () => {
  pastaPagAtual = 1;
  return renderPastaList();
});

document.getElementById('limparFiltrosPastas').addEventListener('click', () => {
  document.getElementById('buscaPasta').value = '';
  document.getElementById('filtroClassificacaoPasta').value = '';
  document.getElementById('filtroSituacaoPasta').value = '';
  pastaPagAtual = 1;
  return renderPastaList();
});

async function gerarRelatorioPastas() {
  const botao = document.getElementById('btnRelatorioPastas');
  if (botao.disabled) return;
  const empresaId = state.empresaId;
  const rotulo = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Gerando…';
  try {
    const consulta = consultaPastasFiltradas();
    const linhas = [];
    const ids = new Set();
    const tamanhoLote = 500;
    let total = null;
    while (consulta && (total === null || linhas.length < total)) {
      const inicio = linhas.length;
      const { data, count, error } = await consulta.range(inicio, inicio + tamanhoLote - 1);
      if (error) throw error;
      if (empresaId !== state.empresaId) return;
      if (!Number.isInteger(count) || (total !== null && total !== count) || (!data?.length && count > inicio)) {
        throw new Error('A lista mudou durante a leitura. Gere o relatório novamente.');
      }
      total = count;
      for (const row of data || []) {
        const pasta = dbParaPasta(row);
        if (ids.has(pasta.id)) throw new Error('A lista mudou durante a leitura. Gere o relatório novamente.');
        ids.add(pasta.id);
        linhas.push({ ...pasta, classificacao: classificacaoDaPasta(pasta), situacao: situacaoDaPasta(pasta.status) });
      }
    }
    if (!linhas.length) {
      toast('Nenhuma pasta encontrada para os filtros selecionados.');
      return;
    }
    const colunas = [
      { key: 'numero', label: 'Nº da pasta' },
      { key: 'classificacao', label: 'Classificação' },
      { key: 'cliente', label: 'Cliente' },
      { key: 'parteContraria', label: 'Parte contrária' },
      { key: 'processo', label: 'Nº do processo' },
      { key: 'tipoServico', label: 'Categoria' },
      { key: 'servico', label: 'Tipo de ação / Serviço' },
      { key: 'situacao', label: 'Situação' }
    ];
    // O Excel interpreta certos prefixos como fórmulas mesmo em campos CSV entre aspas.
    for (const linha of linhas) {
      for (const {key} of colunas) {
        if (/^\s*[=+@-]/.test(linha[key]) && linha[key] !== '-') linha[key] = "'" + linha[key];
      }
    }
    exportarCSV(linhas, colunas, 'relatorio-pastas.csv');
  } catch (err) {
    toast('Erro ao gerar relatório: ' + err.message, 'error');
  } finally {
    botao.disabled = false;
    botao.textContent = rotulo;
  }
}
document.getElementById('btnRelatorioPastas').addEventListener('click', gerarRelatorioPastas);
