// ──────────────────────────────────────────────────────────────────────
// FINANCEIRO
// ──────────────────────────────────────────────────────────────────────

function formatCurrency(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ── Status helpers ────────────────────────────────────────────────────

function _statusCob(c) {
  if (c.status === 'pago') return 'pago';
  if (c.vencimento) {
    const hoje = _isoLocal(new Date());
    if (c.vencimento < hoje) return 'vencido';
  }
  return 'pendente';
}

function _statusCont(c) {
  if (c.status === 'pago') return 'pago';
  if (c.vencimento) {
    const hoje = _isoLocal(new Date());
    if (c.vencimento < hoje) return 'vencido';
  }
  return 'pendente';
}

function _badgeStatus(status) {
  if (status === 'pago')     return '<span class="status-pill status-pill--done">Pago</span>';
  if (status === 'vencido')  return '<span class="status-pill status-pill--danger">Vencido</span>';
  if (status === 'reembolsado') return '<span class="status-pill status-pill--done">Reembolsado</span>';
  return '<span class="status-pill status-pill--warn">Pendente</span>';
}

function _badgeRecorrencia(rec, parcelaNum, parcelaTotal) {
  if (!rec || rec === 'nenhuma') return '<span style="color:var(--mu)">—</span>';
  const map = { semanal:'Semanal', quinzenal:'Quinzenal', mensal:'Mensal',
    bimestral:'Bimestral', trimestral:'Trimestral', semestral:'Semestral', anual:'Anual' };
  const label = map[rec] || rec;
  if (parcelaNum && parcelaTotal) {
    return `<span class="badge-recorr">${label}</span><br><small style="color:var(--mu);font-size:.68rem">${parcelaNum}/${parcelaTotal}</small>`;
  }
  return `<span class="badge-recorr">${label}</span>`;
}

// ── Período de recorrência (show/hide) ───────────────────────────────

function togglePeriodoRecorrencia(prefix) {
  const rec = document.getElementById(prefix + 'Recorrencia').value;
  const wrap = document.getElementById(prefix + 'PeriodoWrap');
  if (wrap) wrap.style.display = rec !== 'nenhuma' ? '' : 'none';
}

// ── Tab switching ─────────────────────────────────────────────────────

// Mês local ao abrir. Vazio mostra todos os meses e null preserva o filtro restaurado.
function finMudarAba(tab, mes = _isoLocal(new Date()).slice(0, 7)) {
  window.historicoHub?.antes();
  const campoMes = tab === 'cobrancas' ? 'filtroFinCobMes' :
    tab === 'contaspagar' ? 'filtroFinContMes' : null;
  if (campoMes && mes !== null) document.getElementById(campoMes).value = mes;
  document.querySelectorAll('[data-fin-tab]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.finTab === tab);
  });
  document.querySelectorAll('.fin-panel').forEach(p => p.classList.add('hidden'));
  const panel = document.getElementById(`fin-panel-${tab}`);
  if (panel) panel.classList.remove('hidden');

  // Show correct action button
  document.getElementById('btnNovaCobranca').classList.add('hidden');
  document.getElementById('btnNovaContaPagar').classList.add('hidden');
  document.getElementById('btnNovaDespesa').classList.add('hidden');
  if (tab === 'cobrancas')   document.getElementById('btnNovaCobranca').classList.remove('hidden');
  if (tab === 'contaspagar') document.getElementById('btnNovaContaPagar').classList.remove('hidden');
  if (tab === 'despesas')    document.getElementById('btnNovaDespesa').classList.remove('hidden');

  if (tab === 'cobrancas')   renderFinCobrancas();
  if (tab === 'contaspagar') renderFinContasPagar();
  if (tab === 'despesas')    renderFinDespesas();
  if (tab === 'relatorio')   renderFinRelatorio();
}

// ── Entry point ───────────────────────────────────────────────────────

function renderFinanceiro() {
  if (!podeAcessar('financeiro')) return;
  sincronizarParcelasFinanceirasExistentes();
  renderFinVisaoGeral();
  // Re-render active tab if not visaogeral
  const active = document.querySelector('[data-fin-tab].is-active')?.dataset?.finTab;
  if (active === 'cobrancas')   renderFinCobrancas();
  if (active === 'contaspagar') renderFinContasPagar();
  if (active === 'despesas')    renderFinDespesas();
}

// ── Visão Geral ───────────────────────────────────────────────────────

function _posicaoFinanceira() {
  const p = state.posicaoFinanceira;
  return p && p.empresa_id === state.empresaId && podeAcessar('financeiro') ? p : null;
}

function _noFluxoFinanceiro(item) {
  const fora = _posicaoFinanceira()?.fora;
  return !fora || !Object.prototype.hasOwnProperty.call(fora, item.id);
}

function _valorFinanceiro(item) {
  return item.status === 'pago' ? (item.valorPago || item.valor) : item.valor;
}

// A posição já inclui movimentos liquidados até o corte, transferências e rendimento líquido.
function _fluxoDeCaixa(pos, ano, entradas, saidas) {
  const base = pos.corrente + pos.fundo;
  let saldo = base;
  const meses = Array.from({length:12}, (_, i) => ({
    mes: ano + '-' + String(i + 1).padStart(2, '0'), entradas:0, saidas:0, variacao:0, pendente:false
  }));
  for (const [tipo, lista] of [['entradas', entradas], ['saidas', saidas]]) {
    for (const item of lista) {
      const pago = item.status === 'pago';
      const dia = (pago && item.dataPagamento) || item.vencimento;
      if (!dia || dia > ano + '-12-31' || Object.hasOwn(pos.fora, item.id)) continue;
      const valor = Math.round(_valorFinanceiro(item) * 100);
      const efeito = tipo === 'entradas' ? valor : -valor;
      if (dia.slice(0, 4) < ano) {
        if (dia > pos.corte) saldo += efeito;
        continue;
      }
      const m = meses[Number(dia.slice(5,7))-1];
      if (!m) continue;
      m[tipo] += valor;
      if (!pago) m.pendente = true;
      if (dia > pos.corte) m.variacao += efeito;
    }
  }
  let acumulado = 0;
  for (const m of meses) {
    acumulado += m.saidas;
    m.acumulado = acumulado;
    saldo += m.variacao;
    m.saldo = m.mes < pos.corte.slice(0,7) ? null : saldo;
  }
  return {base, meses, saldo};
}

function _renderPosicaoFinanceira(ano) {
  const el = document.getElementById('finPosicao');
  if (!el) return;
  const pos = _posicaoFinanceira();
  const aberto = el.querySelector?.('details')?.open;
  el.innerHTML = '';
  if (state.erroPosicaoFinanceira || (pos && state.origemParcelasConfirmada !== state.empresaId)) {
    el.textContent = 'Leitura incompleta. Atualize a página antes de usar os totais.';
    return;
  }
  if (!pos || ano < pos.corte.slice(0,4)) return;
  const itens = [...state.cobrancas, ...state.contasPagar];
  const {base, meses, saldo} = _fluxoDeCaixa(pos, ano, state.cobrancas, state.contasPagar);
  const moeda = n => formatCurrency(n/100);
  const data = iso => escHtml(iso.split('-').reverse().join('/'));
  const labels = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const linhas = meses.map((m,i) => {
    const liquido = m.entradas - m.saidas;
    return `<tr><th scope="row">${labels[i]}${m.pendente?' *':''}</th>
      <td>${moeda(m.entradas)}</td><td>${moeda(m.saidas)}</td>
      <td class="${liquido < 0 ? 'fin-eq-value--red':''}">${moeda(liquido)}</td>
      <td>${moeda(m.acumulado)}</td><td>${m.saldo == null?'—':moeda(m.saldo)}</td></tr>`;
  }).join('');
  const detalhe = lista => lista.map(x => data(x.data)+' · '+moeda(x.centavos)).join(' / ');
  const fora = itens.filter(x => !_noFluxoFinanceiro(x)).map(x =>
    `<li>${escHtml(x.clienteNome || x.descricao)} · ${formatCurrency(_valorFinanceiro(x))} — ${escHtml(pos.fora[x.id])}</li>`).join('');
  el.innerHTML = `<div class="fin-equation fin-equation--annual">
    <div class="fin-eq-block"><span class="fin-eq-label">Conta + fundo em ${data(pos.corte)}</span>
      <span class="fin-eq-value">${moeda(base)}</span>
      <span class="fin-eq-sub">Corrente ${moeda(pos.corrente)} · Fundo líquido ${moeda(pos.fundo)}</span></div>
    <div class="fin-eq-block fin-eq-block--result"><span class="fin-eq-label">Saldo projetado em 31/12/${ano}</span>
      <span class="fin-eq-value">${moeda(saldo)}</span>
      <span class="fin-eq-sub">Considera os lançamentos após o corte, sem novos rendimentos ou despesas não cadastradas.</span></div>
    </div>
    <details class="fin-fluxo" ${aberto?'open':''}><summary>Fluxo mensal e conciliação</summary>
    <div class="fin-fluxo-scroll"><table><thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Resultado</th><th>Gastos acumulados</th><th>Conta + fundo</th></tr></thead><tbody>${linhas}</tbody></table></div>
    <p>* Inclui valores em aberto. O fluxo usa a data de pagamento ou, se pendente, o vencimento. A projeção parte do saldo em ${data(pos.corte)}. Meses anteriores ao corte não têm posição consolidada.</p>
    <p>Saldo inicial da conta em ${pos.corte.slice(0,4)} · ${moeda(pos.abertura)}. Diferença entre extrato e movimentos · ${moeda(pos.diferenca)}. Já incluída no saldo bancário.</p>
    <p>Transferências para o fundo · ${detalhe(pos.aportes)}</p>
    <p>Come-cotas já refletido no fundo líquido · ${detalhe(pos.come_cotas)}</p>
    ${fora?'<strong>Registros preservados fora dos totais</strong><ul>'+fora+'</ul>':''}
    </details>`;
}

function renderFinVisaoGeral() {
  const hoje     = _isoLocal(new Date());
  const mesAtual = hoje.slice(0, 7);
  const em7iso = _addDaysISO(hoje, 7);

  const cobs = (state.cobrancas || []).filter(_noFluxoFinanceiro);
  const conts = (state.contasPagar || []).filter(_noFluxoFinanceiro);

  const anoAtual = hoje.slice(0, 4);
  const anos = new Set([anoAtual]);
  for (const item of [...cobs, ...conts]) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(item.vencimento)) anos.add(item.vencimento.slice(0, 4));
  }
  const seletor = document.getElementById('finAnoVisaoGeral');
  const ano = anos.has(seletor?.value) ? seletor.value : anoAtual;
  if (seletor) {
    seletor.innerHTML = [...anos].sort().reverse().map(a => `<option value="${a}">${a}</option>`).join('');
    seletor.value = ano;
  }
  _renderPosicaoFinanceira(ano);
  const cobsAno = cobs.filter(c => (c.vencimento || '').startsWith(ano + '-'));
  const contsAno = conts.filter(c => (c.vencimento || '').startsWith(ano + '-'));

  // ── Mês atual – Cobranças ──────────────────────────────────────────
  const cobsMes = cobs.filter(c => (c.vencimento || '').startsWith(mesAtual));
  const cobsMesBruto     = cobsMes.reduce((s, c) => s + _valorFinanceiro(c), 0);
  const cobsMesPend      = cobsMes.filter(c => _statusCob(c) !== 'pago');
  const cobsMesPago      = cobsMes.filter(c => c.status === 'pago');
  const cobsMesPendVal   = cobsMesPend.reduce((s, c) => s + c.valor, 0);
  const cobsMesPagoVal   = cobsMesPago.reduce((s, c) => s + (c.valorPago || c.valor), 0);

  // ── Mês atual – Contas a Pagar ─────────────────────────────────────
  const contsMes     = conts.filter(c => (c.vencimento || '').startsWith(mesAtual));
  const contsMesPend = contsMes.filter(c => _statusCont(c) !== 'pago');
  const contsMesPago = contsMes.filter(c => c.status === 'pago');
  const contsMesPendVal = contsMesPend.reduce((s, c) => s + c.valor, 0);
  const contsMesPagoVal = contsMesPago.reduce((s, c) => s + (c.valorPago || c.valor), 0);

  const resultadoMes = cobsMesPagoVal - contsMesPagoVal;

  // ── Consolidado ────────────────────────────────────────────────────
  const cobsPend    = cobsAno.filter(c => _statusCob(c) !== 'pago');
  const cobsVencidas = cobsAno.filter(c => _statusCob(c) === 'vencido');
  const cobsAVencer = cobsAno.filter(c => _statusCob(c) === 'pendente' && c.vencimento > hoje && c.vencimento <= em7iso);

  const cobsPendVal    = cobsPend.reduce((s, c) => s + c.valor, 0);
  const cobsVencidasVal = cobsVencidas.reduce((s, c) => s + c.valor, 0);
  const cobsAVencerVal  = cobsAVencer.reduce((s, c) => s + c.valor, 0);

  const cobsAnoPago = cobsAno.filter(c => c.status === 'pago');
  const cobsAnoPagoVal = cobsAnoPago.reduce((s, c) => s + (c.valorPago || c.valor), 0);
  const cobsAnoPendVal = cobsPendVal;
  const cobsAnoTotalVal = cobsAnoPagoVal + cobsAnoPendVal;

  const contsAnoPago = contsAno.filter(c => c.status === 'pago');
  const contsAnoPend = contsAno.filter(c => _statusCont(c) !== 'pago');
  const contsAnoPagoVal = contsAnoPago.reduce((s, c) => s + (c.valorPago || c.valor), 0);
  const contsAnoPendVal = contsAnoPend.reduce((s, c) => s + c.valor, 0);
  const contsAnoTotalVal = contsAnoPagoVal + contsAnoPendVal;

  const eqResultado = cobsAnoTotalVal - contsAnoTotalVal;

  // ── Fill cards ─────────────────────────────────────────────────────
  _setText('finMesValorBruto',       formatCurrency(cobsMesBruto));
  _setText('finMesValorBrutoSub',    `${cobsMes.length} cobranças`);
  _setText('finMesReceber',          formatCurrency(cobsMesPendVal));
  _setText('finMesReceberSub',       `${cobsMesPend.length} pendente${cobsMesPend.length !== 1 ? 's' : ''}`);
  _setText('finMesRecebidas',        formatCurrency(cobsMesPagoVal));
  _setText('finMesRecebidasSub',     `${cobsMesPago.length} baixa${cobsMesPago.length !== 1 ? 's' : ''}`);
  _setText('finMesPagar',            formatCurrency(contsMesPendVal));
  _setText('finMesPagarSub',         `${contsMesPend.length} conta${contsMesPend.length !== 1 ? 's' : ''}`);
  _setText('finMesPagas',            formatCurrency(contsMesPagoVal));
  _setText('finMesPagasSub',         `${contsMesPago.length} paga${contsMesPago.length !== 1 ? 's' : ''}`);

  const resEl = document.getElementById('finMesResultado');
  if (resEl) {
    resEl.textContent = formatCurrency(resultadoMes);
    resEl.style.color = resultadoMes >= 0 ? '#00c896' : 'var(--red)';
  }
  _setText('finMesResultadoSub', resultadoMes >= 0 ? 'positivo' : 'negativo');

  _setText('finConsolidadoReceber',     formatCurrency(cobsPendVal));
  _setText('finConsolidadoReceberSub',  `${cobsPend.length} cobrança${cobsPend.length !== 1 ? 's' : ''} pendente${cobsPend.length !== 1 ? 's' : ''}`);
  _setText('finConsolidadoVencidas',    formatCurrency(cobsVencidasVal));
  _setText('finConsolidadoVencidasSub', `${cobsVencidas.length} cobranças`);
  _setText('finConsolidadoAVencer',     formatCurrency(cobsAVencerVal));
  _setText('finConsolidadoAVencerSub',  `${cobsAVencer.length} cobranças`);

  _setText('finEqReceber',    formatCurrency(cobsAnoTotalVal));
  _setText('finEqReceberSub', `${cobsAno.length} cobrança${cobsAno.length !== 1 ? 's' : ''}: ${formatCurrency(cobsAnoPagoVal)} recebido + ${formatCurrency(cobsAnoPendVal)} a receber`);
  _setText('finEqPagar',      formatCurrency(contsAnoTotalVal));
  _setText('finEqPagarSub',   `${contsAno.length} conta${contsAno.length !== 1 ? 's' : ''}: ${formatCurrency(contsAnoPagoVal)} pago + ${formatCurrency(contsAnoPendVal)} a pagar`);
  const eqEl = document.getElementById('finEqResultado');
  if (eqEl) {
    eqEl.textContent = formatCurrency(eqResultado);
    eqEl.style.color = eqResultado >= 0 ? '#00c896' : 'var(--red)';
  }
  _setText('finEqResultadoSub', `${eqResultado >= 0 ? 'positivo' : 'negativo'} até Dez/${ano}`);

  // ── Próximos vencimentos — cobranças (7 dias) ─────────────────────
  const proximos = cobs
    .filter(c => _statusCob(c) !== 'pago' && c.vencimento >= hoje && c.vencimento <= em7iso)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .slice(0, 8);

  const proxEl = document.getElementById('finProximos');
  if (proxEl) {
    proxEl.innerHTML = proximos.length
      ? proximos.map(c => {
          const dias = daysUntil(c.vencimento);
          const urgente = dias <= 3;
          const label = dias === 0 ? 'Hoje' : dias === 1 ? 'Amanhã' : `${dias}d`;
          return `<div class="prox-item" data-mes="${escAttr(c.vencimento.slice(0, 7))}" onclick="finMudarAba('cobrancas', this.dataset.mes)">
            <div class="prox-info">
              <span class="prox-desc">${escHtml(c.descricao || '—')}</span>
              <span class="prox-cliente">${escHtml(c.clienteNome || '—')}</span>
            </div>
            <div class="prox-right">
              <span class="prox-valor">${formatCurrency(c.valor)}</span>
              <span class="prox-dias ${urgente ? 'prox-dias--urgente' : ''}">${label}</span>
            </div>
          </div>`;
        }).join('')
      : `<p style="padding:16px 20px;color:var(--mu);font-size:.8rem">Nenhum vencimento nos próximos 7 dias.</p>`;
  }

  // ── Contas a pagar próximas (7 dias) ──────────────────────────────
  const proximasContas = conts
    .filter(c => _statusCont(c) !== 'pago' && c.vencimento >= hoje && c.vencimento <= em7iso)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .slice(0, 8);

  const proxContEl = document.getElementById('finProximosContas');
  if (proxContEl) {
    proxContEl.innerHTML = proximasContas.length
      ? proximasContas.map(c => {
          const dias = daysUntil(c.vencimento);
          const urgente = dias <= 3;
          const label = dias === 0 ? 'Hoje' : dias === 1 ? 'Amanhã' : `${dias}d`;
          return `<div class="prox-item" data-mes="${escAttr(c.vencimento.slice(0, 7))}" onclick="finMudarAba('contaspagar', this.dataset.mes)">
            <div class="prox-info">
              <span class="prox-desc">${escHtml(c.descricao || '—')}</span>
              <span class="prox-cliente">${escHtml(c.tipo || '—')}</span>
            </div>
            <div class="prox-right">
              <span class="prox-valor">${formatCurrency(c.valor)}</span>
              <span class="prox-dias ${urgente ? 'prox-dias--urgente' : ''}">${label}</span>
            </div>
          </div>`;
        }).join('')
      : `<p style="padding:16px 20px;color:var(--mu);font-size:.8rem">Nenhuma conta a pagar nos próximos 7 dias.</p>`;
  }

  // ── Despesas reembolsáveis pendentes ──────────────────────────────
  const despPendentes = (state.despesas || [])
    .filter(d => d.status !== 'reembolsado')
    .sort((a, b) => (a.data || '').localeCompare(b.data || ''))
    .slice(0, 8);

  const despEl = document.getElementById('finDespesasPendentes');
  if (despEl) {
    despEl.innerHTML = despPendentes.length
      ? despPendentes.map(d => {
          const label = d.data ? formatDate(d.data) : '—';
          return `<div class="prox-item" onclick="finMudarAba('despesas')">
            <div class="prox-info">
              <span class="prox-desc">${escHtml(d.descricao || '—')}</span>
              <span class="prox-cliente">${escHtml(d.clienteNome || '—')}</span>
            </div>
            <div class="prox-right">
              <span class="prox-valor">${formatCurrency(d.valor)}</span>
              <span class="prox-dias">${label}</span>
            </div>
          </div>`;
        }).join('')
      : `<p style="padding:16px 20px;color:var(--mu);font-size:.8rem">Nenhuma despesa pendente.</p>`;
  }

  // ── Alertas ────────────────────────────────────────────────────────
  const alertasEl = document.getElementById('finAlertas');
  if (alertasEl) {
    const vencidasHoje = cobs.filter(c => _statusCob(c) === 'vencido' && daysUntil(c.vencimento) >= -3);
    alertasEl.innerHTML = vencidasHoje.length
      ? `<div class="fin-alerta">⚠ ${vencidasHoje.length} cobrança${vencidasHoje.length > 1 ? 's' : ''} vencida${vencidasHoje.length > 1 ? 's' : ''} nos últimos 3 dias — <button class="btn-link-sm" onclick="finMudarAba('cobrancas', '')">ver cobranças</button></div>`
      : '';
  }
}

function _setText(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
}

// ── Cobranças ─────────────────────────────────────────────────────────

function renderFinCobrancas() {
  const busca  = (document.getElementById('buscaCob')?.value || '').toLowerCase();
  const fStatus = document.getElementById('filtroFinCobStatus')?.value || '';
  const fCat    = document.getElementById('filtroFinCobCat')?.value || '';
  const fMes    = document.getElementById('filtroFinCobMes')?.value || '';

  if (fMes) {
    _setText('finCobLabelPend', `A RECEBER EM ${_formatMes(fMes)}`);
    _setText('finCobLabelPago', `✓ RECEBIDO EM ${_formatMes(fMes)}`);
  } else {
    _setText('finCobLabelPend', 'TOTAL A RECEBER');
    _setText('finCobLabelPago', '✓ TOTAL RECEBIDO');
  }

  const lista = (state.cobrancas || []).filter(c => {
    const st = _statusCob(c);
    if (fStatus && st !== fStatus) return false;
    if (fCat && c.categoria !== fCat) return false;
    if (fMes && !(c.vencimento || '').startsWith(fMes)) return false;
    if (busca) {
      const txt = `${c.descricao} ${c.clienteNome}`.toLowerCase();
      if (!txt.includes(busca)) return false;
    }
    return true;
  }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

  const pendentes = lista.filter(c => _statusCob(c) !== 'pago');
  const pagos     = lista.filter(c => c.status === 'pago' && _noFluxoFinanceiro(c));

  _setText('finCobPendente',      formatCurrency(pendentes.reduce((s, c) => s + c.valor, 0)));
  _setText('finCobPendenteCount', `${pendentes.length} cobrança${pendentes.length !== 1 ? 's' : ''} pendente${pendentes.length !== 1 ? 's' : ''}`);
  _setText('finCobPago',          formatCurrency(pagos.reduce((s, c) => s + (c.valorPago || c.valor), 0)));
  _setText('finCobPagoCount',     `${pagos.length} baixa${pagos.length !== 1 ? 's' : ''} registrada${pagos.length !== 1 ? 's' : ''}`);
  _setText('finCobCount',         `${lista.length} registro${lista.length !== 1 ? 's' : ''}`);
  _setText('finCobTotalPendente', formatCurrency(pendentes.reduce((s, c) => s + c.valor, 0)));
  _setText('finCobTotalPago',     formatCurrency(pagos.reduce((s, c) => s + (c.valorPago || c.valor), 0)));

  const tbody = document.getElementById('finCobBody');
  if (!tbody) return;
  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="tbl-empty">Nenhuma cobrança encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = lista.map(c => {
    const st = _statusCob(c);
    const parc = c.parcelaNum ? ` ${c.parcelaNum}/${c.parcelaTotal}` : '';
    const id = escAttr(c.id);
    const forceSerie = _cobrancaTemSerie(c) ? 'true' : 'false';
    return `<tr>
      <td>
        <span class="fin-row-title">${escHtml(c.clienteNome || '—')}</span>
        <span class="fin-row-sub">${escHtml(`${c.descricao || '—'}${parc}`)}</span>
      </td>
      <td>
        ${_catBadge(c.categoria)}
        ${st === 'pago' && c.dataPagamento ? `<span class="fin-row-sub fin-row-sub--pago" style="display:block;margin-top:2px">Pago em ${formatDate(c.dataPagamento)}</span>` : ''}
      </td>
      <td class="fin-cell-date">${c.vencimento ? formatDate(c.vencimento) : '—'}</td>
      <td class="fin-cell-mono">${formatCurrency(_valorFinanceiro(c))}${_noFluxoFinanceiro(c)?'':'<span class="fin-row-sub">Fora do fluxo</span>'}</td>
      <td>${_badgeRecorrencia(c.recorrencia, c.parcelaNum, c.parcelaTotal)}</td>
      <td>${_badgeStatus(st)}</td>
      <td class="fin-actions"><div class="fin-actions-inner">
        ${st !== 'pago'
          ? `<button class="fin-icon-btn fin-icon-btn--pay" title="Dar baixa" onclick="abrirDarBaixa('${id}','cob')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>`
          : `<button class="fin-icon-btn fin-icon-btn--pay fin-icon-btn--paid" title="Desfazer pagamento" onclick="desfazerBaixa('${id}','cob')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>
             <button class="fin-icon-btn" title="Gerar recibo" onclick="gerarReciboPorId('${id}','cob')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></button>`}
        <button class="fin-icon-btn" title="Editar" onclick="abrirModalCobranca('${id}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
        <button class="fin-icon-btn fin-icon-btn--del" title="Excluir" onclick="excluirCobranca('${id}', ${forceSerie})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
      </div></td>
    </tr>`;
  }).join('');

  // Populate clientes datalist
  const dl = document.getElementById('cobClientesList');
  if (dl) dl.innerHTML = (state.clientes || []).map(c => `<option value="${escAttr(c.nome)}">`).join('');
}

// ── Contas a Pagar ────────────────────────────────────────────────────

function renderFinContasPagar() {
  const busca   = (document.getElementById('buscaCont')?.value || '').toLowerCase();
  const fStatus = document.getElementById('filtroFinContStatus')?.value || '';
  const fTipo   = document.getElementById('filtroFinContTipo')?.value || '';
  const fMes    = document.getElementById('filtroFinContMes')?.value || '';

  if (fMes) {
    _setText('finContLabelPend', `A PAGAR EM ${_formatMes(fMes)}`);
    _setText('finContLabelPago', `✓ PAGO EM ${_formatMes(fMes)}`);
  } else {
    _setText('finContLabelPend', 'TOTAL A PAGAR');
    _setText('finContLabelPago', '✓ TOTAL PAGO');
  }

  const lista = (state.contasPagar || []).filter(c => {
    const st = _statusCont(c);
    if (fStatus && st !== fStatus) return false;
    if (fTipo && c.tipo !== fTipo) return false;
    if (fMes && !(c.vencimento || '').startsWith(fMes)) return false;
    if (busca && !(c.descricao || '').toLowerCase().includes(busca)) return false;
    return true;
  }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

  const pendentes = lista.filter(c => _statusCont(c) !== 'pago');
  const pagos     = lista.filter(c => c.status === 'pago' && _noFluxoFinanceiro(c));

  _setText('finContPendente',      formatCurrency(pendentes.reduce((s, c) => s + c.valor, 0)));
  _setText('finContPendenteCount', `${pendentes.length} conta${pendentes.length !== 1 ? 's' : ''} pendente${pendentes.length !== 1 ? 's' : ''}`);
  _setText('finContPago',          formatCurrency(pagos.reduce((s, c) => s + (c.valorPago || c.valor), 0)));
  _setText('finContPagoCount',     `${pagos.length} paga${pagos.length !== 1 ? 's' : ''}`);
  _setText('finContCount',         `${lista.length} registro${lista.length !== 1 ? 's' : ''}`);
  _setText('finContTotalPendente', formatCurrency(pendentes.reduce((s, c) => s + c.valor, 0)));
  _setText('finContTotalPago',     formatCurrency(pagos.reduce((s, c) => s + (c.valorPago || c.valor), 0)));

  const tbody = document.getElementById('finContBody');
  if (!tbody) return;
  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="tbl-empty">Nenhuma conta encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = lista.map(c => {
    const st = _statusCont(c);
    const id = escAttr(c.id);
    const forceSerie = _contaTemSerie(c) ? 'true' : 'false';
    return `<tr>
      <td>
        <span class="fin-row-title">${escHtml(c.descricao || '—')}</span>
        <span class="fin-row-sub">${escHtml(c.tipo || '')}</span>
      </td>
      <td>
        ${c.tipo ? `<span class="fin-cat">${escHtml(c.tipo)}</span>` : '<span style="color:var(--mu)">—</span>'}
        ${st === 'pago' && c.dataPagamento ? `<span class="fin-row-sub fin-row-sub--pago" style="display:block;margin-top:2px">Pago em ${formatDate(c.dataPagamento)}</span>` : ''}
      </td>
      <td class="fin-cell-date">${c.vencimento ? formatDate(c.vencimento) : '—'}</td>
      <td class="fin-cell-mono">${formatCurrency(_valorFinanceiro(c))}${_noFluxoFinanceiro(c)?'':'<span class="fin-row-sub">Fora do fluxo</span>'}</td>
      <td>${_badgeRecorrencia(c.recorrencia, c.parcelaNum, c.parcelaTotal)}</td>
      <td>${_badgeStatus(st)}</td>
      <td class="fin-actions"><div class="fin-actions-inner">
        ${st !== 'pago'
          ? `<button class="fin-icon-btn fin-icon-btn--pay" title="Dar baixa" onclick="abrirDarBaixa('${id}','cont')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>`
          : `<button class="fin-icon-btn fin-icon-btn--pay fin-icon-btn--paid" title="Desfazer pagamento" onclick="desfazerBaixa('${id}','cont')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>
             <button class="fin-icon-btn" title="Gerar recibo" onclick="gerarReciboPorId('${id}','cont')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></button>`}
        <button class="fin-icon-btn" title="Editar" onclick="abrirModalContaPagar('${id}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
        <button class="fin-icon-btn fin-icon-btn--del" title="Excluir" onclick="excluirContaPagar('${id}', ${forceSerie})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
      </div></td>
    </tr>`;
  }).join('');
}

// ── Despesas ──────────────────────────────────────────────────────────

function renderFinDespesas() {
  const busca   = (document.getElementById('buscaDesp')?.value || '').toLowerCase();
  const fStatus = document.getElementById('filtroFinDespStatus')?.value || '';

  const lista = (state.despesas || []).filter(d => {
    if (fStatus && d.status !== fStatus) return false;
    if (busca) {
      const txt = `${d.descricao} ${d.clienteNome}`.toLowerCase();
      if (!txt.includes(busca)) return false;
    }
    return true;
  }).sort((a, b) => (b.data || '').localeCompare(a.data || ''));

  _setText('finDespCount', `${lista.length} registro${lista.length !== 1 ? 's' : ''}`);

  const tbody = document.getElementById('finDespBody');
  if (!tbody) return;
  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="tbl-empty">Nenhuma despesa encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = lista.map(d => {
    const id = escAttr(d.id);
    return `<tr>
    <td>
      <span class="fin-row-title">${escHtml(d.clienteNome || '—')}</span>
      <span class="fin-row-sub">${escHtml(d.descricao || '—')}</span>
    </td>
    <td>
      ${_catBadge(d.categoria)}
      ${d.status === 'reembolsado' ? `<span class="fin-row-sub fin-row-sub--pago" style="display:block;margin-top:2px">Reembolsado${d.dataPagamento ? ' em ' + formatDate(d.dataPagamento) : ''}</span>` : ''}
    </td>
    <td class="fin-cell-date">${d.data ? formatDate(d.data) : '—'}</td>
    <td class="fin-cell-mono">${formatCurrency(d.valor)}</td>
    <td>${_badgeStatus(d.status)}</td>
    <td class="fin-actions"><div class="fin-actions-inner">
      ${d.status !== 'reembolsado'
        ? `<button class="fin-icon-btn fin-icon-btn--pay" title="Registrar reembolso" onclick="abrirDarBaixa('${id}','desp')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button>`
        : `<button class="fin-icon-btn" title="Gerar recibo" onclick="gerarReciboPorId('${id}','desp')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></button>`}
      <button class="fin-icon-btn" title="Editar" onclick="abrirModalDespesa('${id}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
      <button class="fin-icon-btn fin-icon-btn--del" title="Excluir" onclick="excluirDespesa('${id}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
    </div></td>
  </tr>`;
  }).join('');

  // Populate clientes datalist
  const dl = document.getElementById('despClientesList');
  if (dl) dl.innerHTML = (state.clientes || []).map(c => `<option value="${escAttr(c.nome)}">`).join('');
}

// ── Helpers ───────────────────────────────────────────────────────────

const _CAT_COLOR = {
  'Honorários de Êxito':    '#1d8b60',
  'Honorários Mensais':     '#e07a17',
  'Honorários Pro-Labore':  '#8b5cf6',
  'Custas':                 '#1890d8',
  'Diligências':            '#e74d3c',
  'Impostos':               '#dc2626',
  'Outros':                 '#9ca3af',
};

function _catBadge(cat) {
  if (!cat) return '<span style="color:var(--mu)">—</span>';
  return `<span class="fin-cat">${escHtml(cat)}</span>`;
}

function _formatMes(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${meses[m - 1]}/${y}`;
}

// ── Inicializar máscaras de moeda ─────────────────────────────────────

['cobValor', 'contValor', 'despValor', 'baixaValor'].forEach(id => {
  const el = document.getElementById(id);
  if (el) formatarInputMoeda(el);
});

// ── Subtabs event listener ────────────────────────────────────────────

document.querySelectorAll('[data-fin-tab]').forEach(btn => {
  btn.addEventListener('click', () => finMudarAba(btn.dataset.finTab));
});

// ── Filter listeners ──────────────────────────────────────────────────

['buscaCob','filtroFinCobStatus','filtroFinCobCat','filtroFinCobMes'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', renderFinCobrancas);
  document.getElementById(id)?.addEventListener('change', renderFinCobrancas);
});
['buscaCont','filtroFinContStatus','filtroFinContTipo','filtroFinContMes'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', renderFinContasPagar);
  document.getElementById(id)?.addEventListener('change', renderFinContasPagar);
});
['buscaDesp','filtroFinDespStatus'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', renderFinDespesas);
  document.getElementById(id)?.addEventListener('change', renderFinDespesas);
});
['relFinTipo','relFinBusca','relFinStatus','relFinCategoria','relFinDe','relFinAte'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', renderFinRelatorio);
  document.getElementById(id)?.addEventListener('change', renderFinRelatorio);
});
