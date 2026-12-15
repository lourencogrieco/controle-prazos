// ──────────────────────────────────────────────────────────────────────
// CNJ DATAJUD — ANDAMENTOS DO TRIBUNAL
// ──────────────────────────────────────────────────────────────────────

let _andamentosLoadSeq = 0;
let _intimacoesCarregadasDaPasta = null;

function atividadePertenceAPasta(item, pastaId) {
  if (item.pastaId) return item.pastaId === pastaId;
  if (!item.intimacaoId) return false;
  const cache = _intimacoesCarregadasDaPasta;
  const avisos = cache?.empresaId === state.empresaId && cache?.pastaId === pastaId ? cache.itens : state.intimacoes;
  return avisos.some(i => i.pastaId === pastaId && String(i.id) === String(item.intimacaoId));
}

async function consultarIntimacoesDaPasta(empresaId, pastaId) {
  const itens = [];
  let ultimoId = null;
  for (;;) {
    let consulta = db.from('intimacoes_com_pasta').select('*')
      .eq('empresa_id', empresaId).eq('pasta_id_efetiva', pastaId)
      .order('id').limit(200);
    if (ultimoId !== null) consulta = consulta.gt('id', ultimoId);
    const {data, error} = await consulta;
    if (error) return {error};
    itens.push(...data.map(dbParaIntimacao));
    if (data.length < 200) return {data: itens};
    ultimoId = data[data.length - 1].id;
  }
}

async function carregarAndamentosCNJ(pastaId) {
  const seq = ++_andamentosLoadSeq;
  if (typeof prepararEproc === "function") prepararEproc(pastaId);
  const empresaId = state.empresaId;
  const [movimentos, intimacoes] = await Promise.all([consultarMovimentosDaPasta(state.empresaId, pastaId), consultarIntimacoesDaPasta(empresaId, pastaId)]);
  const {data, error} = movimentos;
  if (seq !== _andamentosLoadSeq || state.currentPastaId !== pastaId || state.empresaId !== empresaId) return;
  if (intimacoes.error) toast('Não foi possível atualizar as intimações desta pasta.', 'error');
  else _intimacoesCarregadasDaPasta = {empresaId, pastaId, itens: intimacoes.data};

  if (error) { console.error('Erro ao carregar andamentos:', error); return; }
  // Atualizar índice de processos com os recursais desta pasta
  if (data) {
    for (const a of data) {
      if (a.numero_processo) {
        const chave = a.numero_processo.replace(/\D/g, '');
        if (chave && !_pastasPorProcesso.has(chave)) {
          const pasta = state.pastas.find(p => p.id === pastaId);
          if (pasta) _pastasPorProcesso.set(chave, pasta);
        }
      }
    }
  }

  state.andamentosCNJ = montarAndamentosComIntimacoesVinculadas(data || [], pastaId);
  renderAndamentosNasInstancias(state.andamentosCNJ);
  renderPrazosNaPasta(); renderTarefasNaPasta(); renderSolicitacoesNaPasta();
  await carregarStatusDatajud(pastaId);
}

function grauDaIntimacao(intim) {
  if (typeof grauProcessoIntimacao === 'function') return grauProcessoIntimacao(intim);
  if (intim?.grau) return intim.grau;
  return detectarGrauPorProcesso(intim?.processo, intim?.tribunal);
}

// Detecta a instância pelo número CNJ (NNNNNNN-DD.AAAA.J.TT.OOOO) e/ou nome do tribunal.
// J=1→STF, J=3→STJ, J=4→Federal(TRF), J=8→Estadual; foro 0000→2ª instância.
function detectarGrauPorProcesso(processo, tribunal) {
  const trib = (tribunal || '').toUpperCase();
  if (trib.includes('STF') || trib === 'STF') return 'STF';
  if (trib.includes('STJ') || trib === 'STJ') return 'STJ';

  const digits = (processo || '').replace(/\D/g, '');
  if (digits.length < 20) return 'G1';

  const segmento = digits[13];
  const foro = digits.slice(16, 20);

  if (segmento === '1') return 'STF';
  if (segmento === '3') return 'STJ';
  if (segmento === '4') return foro === '0000' ? 'G2' : 'G1'; // TRF
  // Segmento 8 = Estadual; foro 0000 = CPOSG (2ª instância/recursal)
  return foro === '0000' ? 'G2' : 'G1';
}

function textoAndamentoIntimacao(texto) {
  if (typeof textoLegivelIntimacao === 'function') return textoLegivelIntimacao(texto);
  return String(texto || '').replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function escAndamento(value) {
  const el = document.createElement('textarea');
  el.textContent = value ?? '';
  return el.innerHTML;
}

function normalizarNumeroProcesso(value) {
  return String(value || '').replace(/\D/g, '');
}

function toggleRecursalCard(cardId) {
  const wrap = document.getElementById(cardId);
  const chevron = document.getElementById(cardId + '-chevron');
  if (!wrap) return;
  const open = wrap.style.display !== 'none';
  wrap.style.display = open ? 'none' : '';
  if (chevron) chevron.style.transform = open ? '' : 'rotate(90deg)';
  document.getElementById(cardId + '-toggle')?.setAttribute('aria-expanded', String(!open));
}

function agruparAndamentosPorProcesso(andamentos) {
  const grupos = new Map();

  (andamentos || []).forEach(andamento => {
    const numero = andamento.numero_processo || '';
    const chave = normalizarNumeroProcesso(numero) || '__sem_numero__';

    if (!grupos.has(chave)) {
      grupos.set(chave, {
        chave,
        numero,
        andamentos: [],
      });
    }

    const grupo = grupos.get(chave);
    if (!grupo.numero && numero) grupo.numero = numero;
    grupo.andamentos.push(andamento);
  });

  return Array.from(grupos.values()).sort((a, b) => {
    const dataA = a.andamentos[0]?.data_hora || '';
    const dataB = b.andamentos[0]?.data_hora || '';
    return String(dataB).localeCompare(String(dataA));
  });
}

function montarAndamentosComIntimacoesVinculadas(andamentos, pastaId) {
  const base = [...(andamentos || [])];

  const cache = _intimacoesCarregadasDaPasta;
  const avisos = cache?.empresaId === state.empresaId && cache?.pastaId === pastaId ? cache.itens : state.intimacoes || [];
  const vinculadas = (typeof caixaDeIntimacoes === 'function' ? caixaDeIntimacoes(avisos) : avisos)
    .filter(i => i.pastaId === pastaId && (i.status || 'pendente') !== 'arquivada')
    .map(i => {
      // Classificar o próprio ato: o mesmo CNJ pode ter história em G1 e G2.
      // Não propagar o grau atual da pasta aos movimentos anteriores.
      const grau = grauDaIntimacao(i);

      return {
        id: `intimacao-${i.id}`,
        _virtualIntimacao: true,
        intimacao_id: i.id,
        empresa_id: state.empresaId,
        pasta_id: pastaId,
        numero_processo: i.processo || '',
        data_hora: i.dataPublicacao ? `${i.dataPublicacao}T12:00:00` : null,
        nome: i.tipoDocumento || i.tipoComunicacao || 'Intimação',
        _intimacao: i,
        complemento: [
          i.nomeClasse ? `Classe: ${i.nomeClasse}` : '',
          i.orgao ? `Órgão: ${i.orgao}` : '',
          textoAndamentoIntimacao(i.texto) || '',
        ].filter(Boolean).join('\n'),
        codigo: null,
        is_intimacao: true,
        grau,
        tribunal: i.tribunal || 'intimacoes_pje',
        sincronizado_em: null,
      };
    });

  // Dois eventos distintos podem ocorrer no mesmo segundo. Só ocultar um
  // espelho do CNJ se processo, grau, instante e descrição forem idênticos.
  const evento = a => a.tribunal === 'eproc_tjsp' ? Number(a.complemento?.match(/^eproc · Evento (\d+)/)?.[1] || 0) : 0;
  const chave = a => [normalizarNumeroProcesso(a.numero_processo),a.grau,Date.parse(a.data_hora),String(a.nome).trim().toLowerCase()].join('|');
  const eproc = new Set(base.filter(a => evento(a) && a.numero_processo && Number.isFinite(Date.parse(a.data_hora))).map(chave));
  const visiveis = base.filter(a => a.tribunal !== 'api_publica_tjsp' || a.complemento || !eproc.has(chave(a)));
  return [...visiveis, ...vinculadas]
    .sort((a,b) => (Date.parse(b.data_hora)||0)-(Date.parse(a.data_hora)||0) || evento(b)-evento(a));
}

function grauDoVinculo(v) {
  return ['G1','G2','STJ','STF'].includes(v.grau) ? v.grau : v.tipo === 'Incidente' ? 'G1' : 'G2';
}

function gruposComVinculos(movimentos, vinculos) {
  const grupos = agruparAndamentosPorProcesso(movimentos);
  for (const v of vinculos) {
    const chave = normalizarNumeroProcesso(v.numero);
    let grupo = grupos.find(g => g.chave === chave);
    if (!grupo) {
      grupo = {chave, numero:v.numero, andamentos:[]};
      grupos.push(grupo);
    }
    if (!grupo.classes) grupo.classes = new Set();
    grupo.classes.add(v.classe || v.tipo);
    grupo.classe = [...grupo.classes].join(' · ');
    grupo.tipo = v.tipo;
  }
  return grupos;
}

function mostrarCadastroInstancias(pasta) {
  const vinculos = pasta?.processosVinculados || [];
  for (const grau of ['G1','G2','STJ','STF']) {
    const campo = document.getElementById('cadastroInstancia' + grau);
    if (!campo) continue;
    const registro = vinculos.find(v => v?.tipo === 'Instância' && v.grau === grau);
    campo.textContent = registro ? ['Instância cadastrada', registro.orgao].filter(Boolean).join(' · ') : '';
    campo.hidden = !registro;
  }
}

function formatarDataAndamento(andamento) {
  if (!andamento.data_hora) return '—';
  // O formulário manual guarda apenas o dia escolhido, à meia-noite UTC.
  const opcoes = andamento.tribunal === 'manual' ? { timeZone: 'UTC' } : andamento.tribunal === 'eproc_tjsp' ? {timeZone:'America/Sao_Paulo'} : undefined;
  return new Date(andamento.data_hora).toLocaleDateString('pt-BR', opcoes);
}

function renderAndamentosNasInstancias(andamentos) {
  const body1   = document.getElementById('andamentosBody1');
  const body2   = document.getElementById('andamentosBody2');
  const body2Wrap = document.getElementById('instancia2Body');
  const count1  = document.getElementById('andamentosCount1');
  const count2  = document.getElementById('andamentosCount2');
  const infoEl  = document.getElementById('cnjSyncInfo');
  const badgeEl = document.getElementById('cnjTribunalBadge');
  const num2El  = document.getElementById('instanciaNumero2');
  if (!body1) return;

  const pastaPrincipal = state.pastas.find(p => p.id === state.currentPastaId);
  mostrarCadastroInstancias(pastaPrincipal);
  const vinculados = (pastaPrincipal?.processosVinculados || []).filter(v => v?.tipo === 'Incidente' || v?.tipo === 'Recurso');
  const incidentes = vinculados.filter(v => grauDoVinculo(v) === 'G1');
  const recursos = vinculados.filter(v => grauDoVinculo(v) === 'G2');
  const numerosIncidentes = new Set(incidentes.map(v => normalizarNumeroProcesso(v.numero)));
  numerosIncidentes.delete(normalizarNumeroProcesso(pastaPrincipal?.processo));
  const origem = andamentos.filter(a => !a.grau || a.grau === 'G1' || a.grau === 'JE');
  const g1 = incidentes.length
    ? origem.filter(a => !numerosIncidentes.has(normalizarNumeroProcesso(a.numero_processo)))
    : origem;
  const g2  = andamentos.filter(a => a.grau === 'G2');
  const stj = andamentos.filter(a => a.grau === 'STJ' || a.grau === 'SUP');
  const stf = andamentos.filter(a => a.grau === 'STF');

  const tribunalG1 = g1.find(a => a.tribunal && a.tribunal !== 'manual' && a.tribunal !== 'intimacoes_pje')?.tribunal || '';
  if (badgeEl) badgeEl.textContent = tribunalG1 ? tribunalG1.replace(/^(api_publica_|eproc_)/, '').toUpperCase() : '';

  // Não confundir a data da última consulta com o movimento mais recente.
  if (infoEl) {
    infoEl.textContent = '';
    infoEl.title = '';
  }
  const painel = document.getElementById('fontesAndamentosG1');
  if (painel) {
    const principal = normalizarNumeroProcesso(pastaPrincipal?.processo);
    const datas = new Map();
    const diaSP = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'});
    for (const a of g1) {
      if (!principal || normalizarNumeroProcesso(a.numero_processo)!==principal || !a.data_hora) continue;
      const origem = a._virtualIntimacao ? 'Intimação' : a.tribunal === 'eproc_tjsp' ? 'eproc' :
        a.tribunal?.startsWith('api_publica_') ? 'DataJud' : '';
      const data = Date.parse(a._virtualIntimacao ? a.data_hora.slice(0,10)+'T12:00:00-03:00' : a.data_hora);
      if (origem && Number.isFinite(data) && data > (datas.get(origem)||0)) datas.set(origem,data);
    }
    const linhas = [...datas].sort((a,b)=>b[1]-a[1]).map(([fonte,data])=>fonte+' · '+diaSP.format(data));
    const externa = Math.max(datas.get('Intimação')||0,datas.get('eproc')||0);
    const cnj = datas.get('DataJud');
    const atraso = externa && (!cnj || (externa>cnj && diaSP.format(externa)!==diaSP.format(cnj)));
    painel.textContent = linhas.length ? 'Último registro por fonte   '+linhas.join('   |   ')+
      (atraso ? '   —   Há registros mais recentes fora do DataJud. Confira o tribunal.' : '') : '';
    painel.hidden = !linhas.length;
  }

  const rowHtml = a => {
    const data = formatarDataAndamento(a);
    const isManual = a.tribunal === 'manual';
    const isVirtual = !!a._virtualIntimacao;
    const tipoBadge = a.is_intimacao
      ? '<span style="background:rgba(255,170,0,.15);color:#ffaa00;padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase">Intimação</span>'
      : '<span style="background:var(--s2);color:var(--mu);padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase">Movimento</span>';
    const manualBadge = isManual
      ? '<span style="background:rgba(0,200,150,.12);color:#00c896;padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase;margin-left:4px">Manual</span>'
      : '';
    const vinculoBadge = isVirtual
      ? '<span style="background:var(--ac-soft);color:var(--ac);padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase;margin-left:4px">Vinculada</span>'
      : '';
    const processo = a.numero_processo
      ? `<div style="font-family:'IBM Plex Mono',monospace;font-size:.72rem;color:var(--ac);margin-top:2px">${escAndamento(a.numero_processo)}</div>`
      : '';
    const snippet = a.complemento ? `<div style="font-size:.72rem;color:var(--mu);margin-top:2px">${escAndamento(a.complemento.slice(0,80))}${a.complemento.length > 80 ? '…' : ''}</div>` : '';
    return `<tr style="cursor:pointer" onclick="abrirDetalheAndamento('${a.id}')">
      <td style="white-space:nowrap;font-size:.78rem">${data}</td>
      <td>
        <div style="font-size:.82rem">${escAndamento(a.nome || '—')}</div>
        ${processo}
        ${snippet}
      </td>
      <td style="white-space:nowrap">${tipoBadge}${manualBadge}${vinculoBadge}</td>
    </tr>`;
  };

  // Versão compacta para cards colapsáveis: sem repetir processo em cada linha, mostra nome + descrição
  const rowHtmlCompacto = a => {
    const data = formatarDataAndamento(a);
    const isManual = a.tribunal === 'manual';
    const isVirtual = !!a._virtualIntimacao;
    const tipoBadge = a.is_intimacao
      ? '<span style="background:rgba(255,170,0,.15);color:#ffaa00;padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase">Intimação</span>'
      : '<span style="background:var(--s2);color:var(--mu);padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase">Movimento</span>';
    const manualBadge = isManual
      ? '<span style="background:rgba(0,200,150,.12);color:#00c896;padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase;margin-left:4px">Manual</span>'
      : '';
    const vinculoBadge = isVirtual
      ? '<span style="background:var(--ac-soft);color:var(--ac);padding:2px 6px;border-radius:2px;font-size:9px;letter-spacing:.5px;text-transform:uppercase;margin-left:4px">Vinculada</span>'
      : '';
    const snippet = a.complemento ? `<div style="font-size:.72rem;color:var(--mu);margin-top:2px">${escAndamento(a.complemento.slice(0,80))}${a.complemento.length > 80 ? '…' : ''}</div>` : '';
    return `<tr style="cursor:pointer" onclick="abrirDetalheAndamento('${a.id}')">
      <td style="white-space:nowrap;font-size:.78rem">${data}</td>
      <td>
        <div style="font-size:.82rem">${escAndamento(a.nome || '—')}</div>
        ${snippet}
      </td>
      <td style="white-space:nowrap">${tipoBadge}${manualBadge}${vinculoBadge}</td>
    </tr>`;
  };

  const num1El  = document.getElementById('instanciaNumero1');
  const com1El  = document.getElementById('instanciaComarca1');
  const card1El = document.getElementById('instanciaCard1');
  // The case registry identifies the principal action even before DataJud has
  // supplied movements. Empty movements must not erase it or reuse another case.
  const orgaoAtualRecursal = grauDoOrgaoJulgador(pastaPrincipal?.comarca) === 'G2';
  if (num1El) num1El.textContent = pastaPrincipal?.processo || '—';
  if (com1El) com1El.textContent = orgaoAtualRecursal
    ? 'Comarca de origem: não informada no cadastro'
    : `Comarca: ${pastaPrincipal?.comarca || '—'}`;

  if (g1.length) {
    // Tornar colapsável como os cards recursais
    const tableWrap = card1El ? card1El.querySelector('.andamento-table-wrap') : null;
    if (tableWrap && !tableWrap.id) tableWrap.id = 'g1-card-table';
    if (tableWrap) tableWrap.style.display = 'none';

    // Adicionar chevron e tornar header clicável
    const nameEl = card1El ? card1El.querySelector('.instancia-name') : null;
    if (nameEl && !nameEl.querySelector('.recursal-chevron')) {
      nameEl.style.display = 'flex';
      nameEl.style.alignItems = 'center';
      nameEl.style.gap = '6px';
      nameEl.insertAdjacentHTML('afterbegin', '<span class="recursal-chevron" id="g1-card-table-chevron" style="transition:transform .2s;display:inline-block">▸</span>');
    }
    const row1 = card1El ? card1El.querySelector('.instancia-row') : null;
    if (row1) {
      row1.style.cursor = 'pointer';
      row1.onclick = () => toggleRecursalCard('g1-card-table');
    }
    if (num1El) {
      num1El.style.cursor = 'pointer';
      num1El.onclick = () => toggleRecursalCard('g1-card-table');
    }
    if (com1El) {
      com1El.style.cursor = 'pointer';
      com1El.onclick = () => toggleRecursalCard('g1-card-table');
    }

    body1.innerHTML = g1.map(rowHtmlCompacto).join('');
    if (count1) count1.textContent = `${g1.length} movimentação(ões) · CNJ/DataJud + intimações vinculadas`;
  } else {
    body1.innerHTML = '<tr><td colspan="3" class="tbl-empty">Nenhum andamento de 1ª instância. Clique em "Sincronizar CNJ".</td></tr>';
    if (count1) count1.textContent = '';
    const tableWrap = card1El?.querySelector('.andamento-table-wrap');
    if (tableWrap) tableWrap.style.display = '';
    const row1 = card1El?.querySelector('.instancia-row');
    if (row1) { row1.onclick = null; row1.style.cursor = ''; }
    if (num1El) { num1El.onclick = null; num1El.style.cursor = ''; }
    if (com1El) { com1El.onclick = null; com1El.style.cursor = ''; }
    card1El?.querySelector('.recursal-chevron')?.remove();
  }

  function cardRecursal(grupo, cardId, rotulo) {
    // Extrair classe do primeiro andamento que tenha (ex: "AGRAVO DE INSTRUMENTO")
    const classeRaw = grupo.classe || grupo.andamentos.find(a => a._intimacao?.nomeClasse)
      ?._intimacao?.nomeClasse
      || grupo.andamentos.find(a => a.complemento && a.complemento.includes('Classe:'))
        ?.complemento?.match(/Classe:\s*([^\n]+)/)?.[1]?.trim()
      || '';
    const classeHtml = classeRaw
      ? `<span style="font-size:.72rem;color:var(--mu);margin-left:8px">${escAndamento(classeRaw)}</span>`
      : '';
    const orgao = grupo.andamentos.find(a => a._intimacao?.orgao)?._intimacao.orgao
      || (orgaoAtualRecursal && normalizarNumeroProcesso(grupo.numero) === normalizarNumeroProcesso(pastaPrincipal?.processo)
        ? pastaPrincipal.comarca : '');
    return `
    <div class="instancia-card instancia-card--recursal">
      <div class="instancia-content">
        <button type="button" id="${cardId}-toggle" class="instancia-row instancia-row--recursal" style="cursor:pointer;background:transparent;border:0;color:inherit;padding:0;width:100%;text-align:left" aria-expanded="false" aria-controls="${cardId}" onclick="toggleRecursalCard('${cardId}')">
          <span class="instancia-name" style="display:flex;align-items:center;gap:6px">
            <span class="recursal-chevron" id="${cardId}-chevron" style="transition:transform .2s;display:inline-block">▸</span>
            ${rotulo}
            ${classeHtml}
          </span>
        </button>
        <p class="instancia-num" style="cursor:pointer" onclick="toggleRecursalCard('${cardId}')">${escAndamento(grupo.numero || '—')}</p>
        ${orgao ? `<p class="instancia-comarca">Órgão julgador: ${escAndamento(orgao)}</p>` : ''}
        <div class="andamento-table-wrap" id="${cardId}" style="display:none">
          <table class="andamento-table">
            <thead>
              <tr>
                <th style="width:110px">Data</th>
                <th>Andamento</th>
                <th style="width:90px">Tipo</th>
              </tr>
            </thead>
            <tbody>
              ${grupo.andamentos.length ? grupo.andamentos.map(rowHtmlCompacto).join('') : '<tr><td colspan="3" class="tbl-empty">Nenhum andamento recursal disponível nesta consulta. Histórico de origem preservado em 1ª instância.</td></tr>'}
            </tbody>
          </table>
          <p class="tbl-count">${grupo.andamentos.length} movimentação(ões) recursal(is)</p>
        </div>
      </div>
    </div>
  `;
  }

  const gruposRecursais = [];
  const filhosPorIncidente = new Map();
  const paisValidos = new Set(incidentes.filter(v => v.tipo === 'Incidente').map(v => normalizarNumeroProcesso(v.numero)));
  paisValidos.delete(normalizarNumeroProcesso(pastaPrincipal?.processo));
  for (const grupo of gruposComVinculos(g2, recursos)) {
    const vinculos = recursos.filter(v => normalizarNumeroProcesso(v.numero) === grupo.chave);
    const pai = normalizarNumeroProcesso(vinculos[0]?.numeroPai);
    if (pai && pai !== grupo.chave && paisValidos.has(pai) &&
        vinculos.every(v => v.tipo === 'Recurso' && normalizarNumeroProcesso(v.numeroPai) === pai)) {
      if (!filhosPorIncidente.has(pai)) filhosPorIncidente.set(pai, []);
      filhosPorIncidente.get(pai).push(grupo);
    } else {
      gruposRecursais.push(grupo);
    }
  }
  const secaoIncidentes = document.getElementById('incidentesDaPasta');
  if (secaoIncidentes) {
    secaoIncidentes.hidden = !incidentes.length;
    secaoIncidentes.innerHTML = incidentes.length
      ? '<div class="instancia-head"><strong class="instancia-label">Incidentes e recursos de 1ª instância</strong></div>' +
        gruposComVinculos(origem.filter(a => numerosIncidentes.has(normalizarNumeroProcesso(a.numero_processo))), incidentes).map(v => {
          const movimentos = v.andamentos;
          const filhos = filhosPorIncidente.get(v.chave) || [];
          const arvoreRecursal = filhos.map(g => cardRecursal(g, 'recurso-filho-' + g.chave, 'Recurso · 2ª instância')).join('');
          return `<div class="instancia-card"><div class="instancia-content">
            <strong class="instancia-name">${escAndamento(v.classe || v.tipo)}</strong>
            <p class="instancia-num">${escAndamento(v.numero)}</p>
            ${movimentos.length ? '<table class="andamento-table"><thead><tr><th>Data</th><th>Andamento</th><th>Tipo</th></tr></thead><tbody>' + movimentos.map(rowHtmlCompacto).join('') + '</tbody></table>' : ''}
            ${arvoreRecursal}
          </div></div>`;
        }).join('') : '';
  }

  if ((gruposRecursais.length || orgaoAtualRecursal) && body2Wrap) {
    // A pasta pode identificar o órgão atual antes de haver atos recursais
    // disponíveis. Mostrar a árvore sem inventar nem copiar movimentos G1.
    if (orgaoAtualRecursal && !gruposRecursais.some(g =>
      normalizarNumeroProcesso(g.numero) === normalizarNumeroProcesso(pastaPrincipal?.processo))) {
      gruposRecursais.push({numero:pastaPrincipal?.processo || '',andamentos:[]});
    }
    body2Wrap.innerHTML = gruposRecursais.map((grupo, index) => {
      const nome = grupo.tipo === 'Incidente' ? 'Incidente' : 'Processo recursal';
      return cardRecursal(grupo, 'recursal-card-' + index, gruposRecursais.length > 1 ? nome + ' ' + (index + 1) : nome);
    }).join('');
  } else if (filhosPorIncidente.size && body2Wrap) {
    body2Wrap.innerHTML = '<p class="tbl-empty">Os recursos dos incidentes aparecem junto ao respectivo incidente na árvore da ação principal.</p>';
  } else {
    if (body2Wrap) {
      body2Wrap.innerHTML = `
        <div class="instancia-card">
          <div class="instancia-content">
            <div class="instancia-row instancia-row--recursal">
              <span class="instancia-name">Processo recursal</span>
            </div>
            <p class="instancia-num" id="instanciaNumero2">—</p>
            <div class="andamento-table-wrap">
              <table class="andamento-table">
                <thead>
                  <tr>
                    <th style="width:110px">Data</th>
                    <th>Andamento</th>
                    <th style="width:90px">Tipo</th>
                  </tr>
                </thead>
                <tbody id="andamentosBody2">
                  <tr><td colspan="3" class="tbl-empty">Nenhum andamento recursal encontrado.</td></tr>
                </tbody>
              </table>
              <p class="tbl-count" id="andamentosCount2"></p>
            </div>
          </div>
        </div>
      `;
    } else if (body2) {
      body2.innerHTML = '<tr><td colspan="3" class="tbl-empty">Nenhum andamento recursal encontrado.</td></tr>';
      if (count2) count2.textContent = '';
    }
  }

  if (num2El && !body2Wrap) num2El.textContent = g2.find(a => a.numero_processo)?.numero_processo || '—';

  // STJ
  _renderInstanciaSuperior(stj, 'instanciaSTJBody', 'andamentosBodySTJ', 'andamentosCountSTJ', 'instanciaNumeroSTJ', 'Recurso ao STJ', 'STJ', rowHtmlCompacto, vinculados.filter(v => grauDoVinculo(v) === 'STJ'));

  // STF
  _renderInstanciaSuperior(stf, 'instanciaSTFBody', 'andamentosBodySTF', 'andamentosCountSTF', 'instanciaNumeroSTF', 'Recurso ao STF', 'STF', rowHtmlCompacto, vinculados.filter(v => grauDoVinculo(v) === 'STF'));
}

function _renderInstanciaSuperior(lista, bodyWrapId, bodyId, countId, numId, label, sigla, rowHtml, vinculos = []) {
  const bodyWrap = document.getElementById(bodyWrapId);
  if (!bodyWrap) return;

  if (lista.length || vinculos.length) {
    const grupos = gruposComVinculos(lista, vinculos);
    bodyWrap.innerHTML = grupos.map((grupo, index) => `
      <div class="instancia-card instancia-card--recursal">
        <div class="instancia-content">
          <div class="instancia-row instancia-row--recursal">
            <span class="instancia-name">${escAndamento(grupo.classe || grupo.tipo || label)}${grupos.length > 1 ? ` ${index + 1}` : ''}</span>
          </div>
          <p class="instancia-num">${escAndamento(grupo.numero || '—')}</p>
          <div class="andamento-table-wrap">
            <table class="andamento-table">
              <thead>
                <tr>
                  <th style="width:110px">Data</th>
                  <th>Andamento</th>
                  <th style="width:90px">Tipo</th>
                </tr>
              </thead>
              <tbody>
                ${grupo.andamentos.map(rowHtml).join('')}
              </tbody>
            </table>
            <p class="tbl-count">${grupo.andamentos.length} movimentação(ões) no ${sigla}</p>
          </div>
        </div>
      </div>
    `).join('');
  } else {
    bodyWrap.innerHTML = `
      <div class="instancia-card">
        <div class="instancia-content">
          <div class="instancia-row instancia-row--recursal">
            <span class="instancia-name">${label}</span>
          </div>
          <p class="instancia-num" id="${numId}">—</p>
          <div class="andamento-table-wrap">
            <table class="andamento-table">
              <thead>
                <tr>
                  <th style="width:110px">Data</th>
                  <th>Andamento</th>
                  <th style="width:90px">Tipo</th>
                </tr>
              </thead>
              <tbody id="${bodyId}">
                <tr><td colspan="3" class="tbl-empty">Nenhum andamento no ${sigla} encontrado.</td></tr>
              </tbody>
            </table>
            <p class="tbl-count" id="${countId}"></p>
          </div>
        </div>
      </div>
    `;
  }
}


// ── ANDAMENTO MANUAL ─────────────────────────────────────────────────────────

const nomesGrausAndamento = { G1: '1ª instância', G2: '2ª instância / recursal', STJ: 'STJ', STF: 'STF' };

function prepararDestinosAndamento(pasta, grauDaSecao, movimento) {
  const sel = document.getElementById('andManualProcessoDestino');
  sel.replaceChildren();
  const grauCanonico = grau => ({ JE: 'G1', SUP: 'STJ' }[grau] || grau || 'G1');
  const opcoes = new Map();
  function adicionar(grau, numero) {
    grau = grauCanonico(grau);
    if (grauDaSecao && grau !== grauDaSecao) return;
    const chave = grau + '|' + (normalizarNumeroProcesso(numero) || numero || '');
    if (!opcoes.has(chave)) {
      const valor = grau + '|' + (numero || '');
      sel.add(new Option([nomesGrausAndamento[grau] || grau, numero].filter(Boolean).join(' — '), valor));
      opcoes.set(chave, valor);
    }
    return opcoes.get(chave);
  }

  adicionar('G1', pasta.processo);
  for (const v of pasta.processosVinculados || []) {
    if (v?.numero && ['Incidente', 'Recurso'].includes(v.tipo)) adicionar(grauDoVinculo(v), v.numero);
  }
  for (const a of state.andamentosCNJ || []) {
    if (a.pasta_id === pasta.id && a.numero_processo) adicionar(a.grau, a.numero_processo);
  }
  if (movimento) {
    const atual = adicionar(movimento.grau, movimento.numero_processo);
    for (const grau of ['G2', 'STJ', 'STF']) {
      sel.add(new Option('+ Novo processo — ' + nomesGrausAndamento[grau], grau + '|__novo__'));
    }
    sel.value = atual;
    // Uma edição de texto deve preservar o grau e o número originais dos cadastros antigos.
    sel.selectedOptions[0].value = (movimento.grau || 'G1') + '|' + (movimento.numero_processo || '');
  } else if (!sel.length) {
    adicionar(grauDaSecao, '');
  } else if (sel.length > 1) {
    sel.insertBefore(new Option('Selecione o processo', ''), sel.firstChild);
    sel.value = '';
  }
  sel.required = true;
  document.getElementById('andManualDestinoWrap').hidden = sel.length === 1;
  toggleNovoProcessoInput();
}

function toggleNovoProcessoInput() {
  const sel = document.getElementById('andManualProcessoDestino');
  const wrap = document.getElementById('andManualNovoProcessoWrap');
  if (!sel || !wrap) return;
  wrap.style.display = sel.value.includes('__novo__') ? '' : 'none';
}

document.querySelectorAll('[data-andamento-grau]').forEach(botao => {
  botao.addEventListener('click', () => abrirAndamentoManual(botao.dataset.andamentoGrau));
});

function abrirAndamentoManual(grau) {
  if (!podeEditarRegistro()) return toast('Seu perfil permite apenas consultar esta pasta.', 'error');
  if (!nomesGrausAndamento[grau]) return;
  const pasta = state.pastas.find(p => p.id === state.currentPastaId);
  if (!pasta) { toast('Abra uma pasta primeiro.', 'error'); return; }
  document.getElementById('andManualId').value      = '';
  document.getElementById('andManualPastaId').value = pasta.id;
  document.getElementById('andManualData').value    = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  document.getElementById('andManualTipo').value    = '';
  document.getElementById('andManualDesc').value    = '';
  document.getElementById('andManualNovoProcesso').value = '';
  document.getElementById('andManualModalTitle').textContent = 'Lançar andamento · ' + nomesGrausAndamento[grau];
  document.getElementById('btnSalvarAndManual').textContent  = 'Salvar';
  prepararDestinosAndamento(pasta, grau);
  document.getElementById('modalAndamentoManual').classList.add('open');
}

document.getElementById('formAndamentoManual').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarAndManual');
  if (btn.disabled || !podeEditarRegistro()) return;
  const andId   = document.getElementById('andManualId').value;
  const isEdit  = !!andId;
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    const pastaId = document.getElementById('andManualPastaId').value;
    const pasta   = state.pastas.find(p => p.id === pastaId);
    const data    = document.getElementById('andManualData').value;
    const tipo    = document.getElementById('andManualTipo').value;
    const desc    = document.getElementById('andManualDesc').value.trim();

    // Extrair grau e numero_processo do dropdown de processo destino
    const destino = document.getElementById('andManualProcessoDestino').value;
    if (!destino) { toast('Selecione o processo de destino.', 'error'); return; }
    const [grau, processoDestino] = destino.split('|');
    let numeroProcesso;
    if (processoDestino === '__novo__') {
      numeroProcesso = (document.getElementById('andManualNovoProcesso').value || '').trim();
      if (!numeroProcesso) { toast('Informe o número do novo processo.', 'error'); return; }
    } else {
      numeroProcesso = processoDestino;
    }

    if (!pasta || pasta.id !== state.currentPastaId) { toast('Reabra a pasta e tente novamente.', 'error'); return; }
    if (!data || !tipo || !desc) { toast('Preencha data, tipo e descrição do andamento.', 'error'); return; }

    if (isEdit) {
      const { error } = await db.from('andamentos_processo').update({
        data_hora:       data + 'T00:00:00Z',
        nome:            tipo,
        complemento:     desc,
        grau,
        numero_processo: numeroProcesso,
        is_intimacao:    /intima[çc]/i.test(tipo),
      }).eq('id', andId).eq('empresa_id', state.empresaId);
      if (error) { toast('Erro ao atualizar: ' + error.message, 'error'); return; }
      toast('Andamento atualizado!');
    } else {
      const row = {
        empresa_id:      state.empresaId,
        pasta_id:        pastaId,
        numero_processo: numeroProcesso,
        data_hora:       data + 'T00:00:00Z',
        nome:            tipo,
        complemento:     desc,
        codigo:          null,
        is_intimacao:    /intima[çc]/i.test(tipo),
        grau,
        tribunal:        'manual',
        sincronizado_em: new Date().toISOString(),
      };
      const { error } = await db.from('andamentos_processo').insert(row);
      if (error) { toast('Erro ao salvar: ' + error.message, 'error'); return; }
      toast('Andamento lançado com sucesso!');
    }

    document.getElementById('modalAndamentoManual').classList.remove('open');

    const { data: rows, error: reloadError } = await consultarMovimentosDaPasta(state.empresaId, pastaId);
    if (reloadError) { toast('Andamento salvo, mas a lista não recarregou: ' + reloadError.message, 'error'); return; }
    if (state.currentPastaId !== pastaId) return;
    state.andamentosCNJ = montarAndamentosComIntimacoesVinculadas(rows || [], pastaId);
    renderAndamentosNasInstancias(state.andamentosCNJ);
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = isEdit ? 'Atualizar' : 'Salvar';
  }
});

// ── DETALHE DO ANDAMENTO ─────────────────────────────────────────────────────

function podeExcluirAndamento(a) {
  if (!a || a._virtualIntimacao) return false;
  if (!(typeof podeEditarRegistro === 'function' ? podeEditarRegistro() : true)) return false;
  return !!a.pasta_id && !String(a.id || '').startsWith('intimacao-');
}

function abrirDetalheAndamento(andamentoId) {
  const a = state.andamentosCNJ.find(x => x.id === andamentoId);
  if (!a) { toast('Andamento não encontrado.', 'error'); return; }
  state.currentAndamento = a;

  const isManual = a.tribunal === 'manual';
  const isVirtual = !!a._virtualIntimacao;
  const intimacao = isVirtual
    ? (a._intimacao || state.intimacoes.find(i => String(i.id) === String(a.intimacao_id)))
    : null;
  const grauMap  = { G1: '1ª Instância', G2: '2ª Instância', STJ: 'Superior Tribunal de Justiça', STF: 'Supremo Tribunal Federal', SUP: 'Superior Tribunal de Justiça', JE: 'Juizado Especial' };
  const data     = formatarDataAndamento(a);

  document.getElementById('detalheAndTitulo').textContent = a.nome || 'Andamento';
  document.getElementById('detalheAndInfo').innerHTML = `
    <div>
      <div class="field-label">Data</div>
      <div style="font-size:.85rem;margin-top:4px">${escAndamento(data)}</div>
    </div>
    <div>
      <div class="field-label">Instância</div>
      <div style="font-size:.85rem;margin-top:4px">${escAndamento(grauMap[a.grau] || a.grau || '—')}</div>
    </div>
    <div>
      <div class="field-label">Tipo</div>
      <div style="font-size:.85rem;margin-top:4px">${a.is_intimacao ? 'Intimação' : 'Movimento'}${isVirtual ? ' vinculada' : ''}</div>
    </div>
    <div>
      <div class="field-label">Origem</div>
      <div style="font-size:.85rem;margin-top:4px">${escAndamento(isVirtual ? 'Intimações' : (isManual ? 'Manual' : a.tribunal === 'eproc_tjsp' ? 'eproc · TJSP' : (a.tribunal || '—').replace('api_publica_', '').toUpperCase()))}</div>
    </div>
    <div style="grid-column:1 / -1">
      <div class="field-label">Processo</div>
      <div style="font-family:'IBM Plex Mono',monospace;font-size:.85rem;margin-top:4px;color:var(--ac)">${escAndamento(a.numero_processo || '—')}</div>
    </div>
  `;
  document.getElementById('detalheAndDesc').textContent = a.complemento || '(sem descrição)';

  const editBtn   = document.getElementById('btnEditarAndamento');
  const excluirBtn = document.getElementById('btnExcluirAndamento');
  const uploadBtn = document.getElementById('btnUploadDocAndamento');
  const lerIntimBtn = document.getElementById('btnLerIntimacaoAndamento');
  const prazoIntimBtn = document.getElementById('btnCriarPrazoAndamento');
  if (editBtn)    editBtn.style.display    = isManual ? '' : 'none';
  if (excluirBtn) {
    excluirBtn.style.display = podeExcluirAndamento(a) || (isVirtual && !intimacao?.soVps) ? '' : 'none';
    excluirBtn.textContent = isVirtual ? 'Remover vínculo' : '✕ Excluir';
  }
  if (uploadBtn)  uploadBtn.style.display  = isVirtual ? 'none' : '';
  if (lerIntimBtn) {
    lerIntimBtn.style.display = intimacao ? '' : 'none';
    lerIntimBtn.onclick = () => {
      document.getElementById('modalDetalheAndamento').classList.remove('open');
      lerIntimacao(intimacao);
    };
  }
  const tarefaBtn = document.getElementById('btnCriarTarefaAndamento');
  if (tarefaBtn) {
    tarefaBtn.style.display = intimacao ? '' : 'none';
    tarefaBtn.onclick = () => {
      document.getElementById('modalDetalheAndamento').classList.remove('open');
      criarTarefaDaIntimacao(intimacao);
    };
  }
  if (prazoIntimBtn) {
    prazoIntimBtn.style.display = intimacao ? '' : 'none';
    prazoIntimBtn.onclick = () => {
      document.getElementById('modalDetalheAndamento').classList.remove('open');
      criarPrazoDaIntimacao(intimacao);
    };
  }

  if (isVirtual) {
    const docs = document.getElementById('detalheAndDocs');
    if (docs) docs.innerHTML = '<p class="tbl-empty">Documentos devem ser anexados pela pasta ou por um andamento lançado manualmente.</p>';
  } else {
    carregarDocumentosDetalhe(andamentoId);
  }
  document.getElementById('modalDetalheAndamento').classList.add('open');
}

async function excluirAndamentoAtual() {
  const a = state.currentAndamento;
  if (!a) return;

  if (a._virtualIntimacao) {
    const intimacaoId = a.intimacao_id || a._intimacao?.id;
    if (!intimacaoId) return;
    if (!confirm('Remover o vínculo desta intimação com a pasta?')) return;
    const { error } = await db.rpc('vincular_intimacao_pasta', {
      p_intimacao_id: String(intimacaoId),
      p_pasta_id: null,
      p_grau: null,
    });
    if (error) { toast('Erro ao remover vínculo: ' + error.message, 'error'); return; }
    const intim = state.intimacoes.find(i => String(i.id) === String(intimacaoId));
    if (intim) intim.pastaId = null;
    document.getElementById('modalDetalheAndamento').classList.remove('open');
    toast('Vínculo da intimação removido.');
    if (state.currentPastaId && typeof carregarAndamentosCNJ === 'function') carregarAndamentosCNJ(state.currentPastaId);
    if (typeof renderIntimacoesAba === 'function') renderIntimacoesAba();
    return;
  }

  if (!podeExcluirAndamento(a)) return;
  if (!confirm('Excluir este andamento? Esta ação não pode ser desfeita.')) return;
  const { error } = await db.from('andamentos_processo')
    .delete()
    .eq('id', a.id)
    .eq('empresa_id', state.empresaId);
  if (error) { toast('Erro ao excluir: ' + error.message, 'error'); return; }
  document.getElementById('modalDetalheAndamento').classList.remove('open');
  toast('Andamento excluído.');
  const { data: rows, error: reloadError } = await consultarMovimentosDaPasta(state.empresaId, a.pasta_id);
  if (reloadError) { toast('Andamento excluído, mas a lista não recarregou: ' + reloadError.message, 'error'); return; }
  if (state.currentPastaId !== a.pasta_id) return;
  state.andamentosCNJ = montarAndamentosComIntimacoesVinculadas(rows || [], state.currentPastaId);
  renderAndamentosNasInstancias(state.andamentosCNJ);
}

function editarAndamentoAtual() {
  const a = state.currentAndamento;
  if (!a || a.tribunal !== 'manual') return;
  document.getElementById('modalDetalheAndamento').classList.remove('open');

  const pasta = state.pastas.find(p => p.id === a.pasta_id);
  if (!pasta || pasta.id !== state.currentPastaId) return;
  document.getElementById('andManualId').value      = a.id;
  document.getElementById('andManualPastaId').value = a.pasta_id;
  document.getElementById('andManualData').value    = a.data_hora?.slice(0, 10) || '';
  document.getElementById('andManualTipo').value    = a.nome || '';
  document.getElementById('andManualDesc').value    = a.complemento || '';
  document.getElementById('andManualNovoProcesso').value = '';
  prepararDestinosAndamento(pasta, null, a);
  document.getElementById('andManualModalTitle').textContent = 'Editar Andamento';
  document.getElementById('btnSalvarAndManual').textContent  = 'Atualizar';
  document.getElementById('modalAndamentoManual').classList.add('open');
}

async function carregarDocumentosDetalhe(andamentoId) {
  const el = document.getElementById('detalheAndDocs');
  if (!el) return;
  el.innerHTML = '<div style="color:var(--mu);font-size:.78rem;padding:6px 0">Carregando…</div>';
  const { data } = await db.from('documentos_pasta')
    .select('*')
    .eq('andamento_id', andamentoId)
    .eq('empresa_id', state.empresaId)
    .order('created_at', { ascending: false });
  const docs = data || [];
  if (!docs.length) {
    el.innerHTML = '<div style="color:var(--mu);font-size:.78rem;padding:6px 0">Nenhum documento vinculado</div>';
    return;
  }
  el.innerHTML = docs.map(d => {
    const tamanho = d.tamanho_bytes
      ? (d.tamanho_bytes > 1048576 ? (d.tamanho_bytes / 1048576).toFixed(1) + ' MB' : Math.round(d.tamanho_bytes / 1024) + ' KB')
      : '—';
    return `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:var(--s2);border-radius:2px;margin-bottom:6px">
      <div>
        <div style="font-size:.82rem">${d.nome}</div>
        <div style="font-size:.72rem;color:var(--mu)">${d.tipo ? d.tipo + ' · ' : ''}${tamanho}</div>
      </div>
      <div style="display:flex;align-items:center;gap:16px">
        <button class="btn-link-sm" onclick="baixarDocumento('${d.storage_path}','${d.nome}')">⬇ Baixar</button>
        <button class="btn-icon btn-icon--danger" title="Excluir documento" onclick="excluirDocumentoAndamento('${d.id}','${d.storage_path}','${state.currentAndamento?.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
            <path d="M10 11v6M14 11v6M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    </div>`;
  }).join('');
}
