// ── Recibo ────────────────────────────────────────────────────────────

function gerarReciboPorId(id, tipo) {
  const fontes = {
    cob: state.cobrancas || [],
    cont: state.contasPagar || [],
    desp: state.despesas || [],
  };
  const item = fontes[tipo]?.find(x => x.id === id);
  if (!item) {
    toast('Registro não encontrado para gerar recibo.', 'error');
    return;
  }
  gerarRecibo(item, tipo);
}

function gerarRecibo(item, tipo) {
  const empresa = escHtml(state.meuPerfil?.empresa_nome || 'Escritório');
  const dataPgto = escHtml(item.dataPagamento ? formatDate(item.dataPagamento) : formatDate(item.data) || '—');
  const valorPago = escHtml(formatCurrency(item.valorPago || item.valor));
  const cliente  = escHtml(item.clienteNome || '—');
  const descricao = escHtml(item.descricao || '—');

  const html = `<!DOCTYPE html><html lang="pt-BR">
<head><meta charset="UTF-8"><title>Recibo</title>
<style>
  body { font-family: Arial, sans-serif; max-width: 600px; margin: 40px auto; padding: 20px; color: #222; }
  h1 { font-size: 1.4rem; border-bottom: 2px solid #222; padding-bottom: 8px; }
  .rec-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #eee; font-size: .9rem; }
  .rec-row strong { font-weight: 600; }
  .rec-valor { font-size: 1.6rem; font-weight: 700; text-align: center; margin: 20px 0; }
  .rec-foot { margin-top: 40px; font-size: .8rem; color: #666; text-align: center; }
  @media print { body { margin: 20px; } }
</style></head>
<body>
<h1>RECIBO DE ${tipo === 'desp' ? 'REEMBOLSO' : 'PAGAMENTO'}</h1>
<div class="rec-row"><span>Empresa</span><strong>${empresa}</strong></div>
${tipo !== 'cont' ? `<div class="rec-row"><span>Cliente</span><strong>${cliente}</strong></div>` : ''}
<div class="rec-row"><span>Descrição</span><strong>${descricao}</strong></div>
<div class="rec-row"><span>Data do pagamento</span><strong>${dataPgto}</strong></div>
<div class="rec-valor">${valorPago}</div>
<p style="text-align:center;font-size:.85rem">Recibo emitido em ${new Date().toLocaleDateString('pt-BR')}</p>
<div class="rec-foot">Este documento é um comprovante de ${tipo === 'desp' ? 'reembolso' : 'pagamento'} gerado pelo Legal Hub.</div>
<script>window.print();<\/script>
</body></html>`;

  const w = window.open('', '_blank', 'width=700,height=600');
  if (!w) { toast('Permita abrir a janela de impressão neste navegador.', 'error'); return; }
  w.document.write(html);
  w.document.close();
}

// ── Relatórios ────────────────────────────────────────────────────────

function renderFinRelatorio() {
  const tipo     = document.getElementById('relFinTipo')?.value || 'cobrancas';
  const busca    = (document.getElementById('relFinBusca')?.value || '').toLowerCase();
  const fStatus  = document.getElementById('relFinStatus')?.value || '';
  const fCat     = document.getElementById('relFinCategoria')?.value || '';
  const fDe      = document.getElementById('relFinDe')?.value || '';
  const fAte     = document.getElementById('relFinAte')?.value || '';

  let lista = [];
  let thead = '';
  let rowFn;

  if (tipo === 'cobrancas') {
    lista = (state.cobrancas || []).filter(c => {
      if (!_noFluxoFinanceiro(c)) return false;
      const st = _statusCob(c);
      const stMap = { pago: 'pago', vencido: 'vencido', pendente: 'pendente' };
      if (fStatus) {
        const mapped = fStatus === 'pago' ? 'pago' : fStatus;
        if (st !== mapped) return false;
      }
      if (fCat && c.categoria !== fCat) return false;
      if (fDe  && (c.vencimento || '') < fDe)  return false;
      if (fAte && (c.vencimento || '') > fAte + '-31') return false;
      if (busca && !`${c.descricao} ${c.clienteNome}`.toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

    thead = `<tr>
      <th style="width:26%">Descrição</th><th style="width:16%">Cliente</th>
      <th style="width:13%">Categoria</th><th style="width:10%">Vencimento</th>
      <th style="width:11%">Valor</th><th style="width:10%">Recorrência</th>
      <th style="width:8%">Status</th><th style="width:6%">Pago em</th>
    </tr>`;
    rowFn = c => {
      const st = _statusCob(c);
      return `<tr>
        <td><span class="fin-row-title">${escHtml(c.descricao || '—')}</span></td>
        <td><span class="fin-row-sub" style="color:var(--fg)">${escHtml(c.clienteNome || '—')}</span></td>
        <td>${_catBadge(c.categoria)}</td>
        <td class="fin-cell-date">${c.vencimento ? formatDate(c.vencimento) : '—'}</td>
        <td class="fin-cell-mono">${formatCurrency(_valorFinanceiro(c))}</td>
        <td>${_badgeRecorrencia(c.recorrencia, c.parcelaNum, c.parcelaTotal)}</td>
        <td>${_badgeStatus(st)}</td>
        <td class="fin-cell-date">${c.dataPagamento ? formatDate(c.dataPagamento) : '—'}</td>
      </tr>`;
    };

  } else if (tipo === 'contaspagar') {
    lista = (state.contasPagar || []).filter(c => {
      if (!_noFluxoFinanceiro(c)) return false;
      const st = _statusCont(c);
      if (fStatus && st !== fStatus) return false;
      if (fCat && c.tipo !== fCat) return false;
      if (fDe  && (c.vencimento || '') < fDe)  return false;
      if (fAte && (c.vencimento || '') > fAte + '-31') return false;
      if (busca && !(c.descricao || '').toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

    thead = `<tr>
      <th style="width:34%">Descrição</th><th style="width:16%">Tipo</th>
      <th style="width:12%">Vencimento</th><th style="width:12%">Valor</th>
      <th style="width:11%">Recorrência</th><th style="width:9%">Status</th>
      <th style="width:6%">Pago em</th>
    </tr>`;
    rowFn = c => {
      const st = _statusCont(c);
      return `<tr>
        <td><span class="fin-row-title">${escHtml(c.descricao || '—')}</span></td>
        <td>${escHtml(c.tipo || '—')}</td>
        <td class="fin-cell-date">${c.vencimento ? formatDate(c.vencimento) : '—'}</td>
        <td class="fin-cell-mono">${formatCurrency(_valorFinanceiro(c))}</td>
        <td>${_badgeRecorrencia(c.recorrencia, c.parcelaNum, c.parcelaTotal)}</td>
        <td>${_badgeStatus(st)}</td>
        <td class="fin-cell-date">${c.dataPagamento ? formatDate(c.dataPagamento) : '—'}</td>
      </tr>`;
    };

  } else {
    lista = (state.despesas || []).filter(d => {
      if (fStatus) {
        const stNorm = fStatus === 'pago' ? 'reembolsado' : fStatus;
        if (d.status !== stNorm) return false;
      }
      if (fCat && d.categoria !== fCat) return false;
      if (fDe  && (d.data || '') < fDe)  return false;
      if (fAte && (d.data || '') > fAte + '-31') return false;
      if (busca && !`${d.descricao} ${d.clienteNome}`.toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (b.data || '').localeCompare(a.data || ''));

    thead = `<tr>
      <th style="width:30%">Descrição</th><th style="width:18%">Cliente</th>
      <th style="width:14%">Categoria</th><th style="width:10%">Data</th>
      <th style="width:12%">Valor</th><th style="width:10%">Status</th>
    </tr>`;
    rowFn = d => `<tr>
      <td><span class="fin-row-title">${escHtml(d.descricao || '—')}</span></td>
      <td><span class="fin-row-sub" style="color:var(--fg)">${escHtml(d.clienteNome || '—')}</span></td>
      <td>${escHtml(d.categoria || '—')}</td>
      <td class="fin-cell-date">${d.data ? formatDate(d.data) : '—'}</td>
      <td class="fin-cell-mono">${formatCurrency(d.valor)}</td>
      <td>${_badgeStatus(d.status)}</td>
    </tr>`;
  }

  // Totalizadores
  const total    = lista.reduce((s, r) => s + (_valorFinanceiro(r) || 0), 0);
  const pagos    = lista.filter(r => r.status === 'pago' || r.status === 'reembolsado');
  const pendentes = lista.filter(r => r.status !== 'pago' && r.status !== 'reembolsado');
  const totEl = document.getElementById('relFinTotais');
  if (totEl) {
    totEl.innerHTML = `
      <div class="fin-bar-block fin-bar-block--pend" style="flex:none;min-width:200px">
        <span class="fin-bar-label">TOTAL</span>
        <span class="fin-bar-value">${formatCurrency(total)}</span>
        <span class="fin-bar-count">${lista.length} registro${lista.length !== 1 ? 's' : ''}</span>
      </div>
      <div class="fin-bar-block fin-bar-block--pago" style="flex:none;min-width:200px">
        <span class="fin-bar-label">PAGO / RECEBIDO</span>
        <span class="fin-bar-value fin-bar-value--green">${formatCurrency(pagos.reduce((s,r) => s + (r.valorPago || r.valor || 0), 0))}</span>
        <span class="fin-bar-count">${pagos.length} baixa${pagos.length !== 1 ? 's' : ''}</span>
      </div>
      <div class="fin-bar-block" style="flex:none;min-width:200px;border-left:3px solid var(--mu)">
        <span class="fin-bar-label">PENDENTE</span>
        <span class="fin-bar-value" style="color:var(--mu)">${formatCurrency(pendentes.reduce((s,r) => s + (_valorFinanceiro(r) || 0), 0))}</span>
        <span class="fin-bar-count">${pendentes.length} pendente${pendentes.length !== 1 ? 's' : ''}</span>
      </div>`;
  }

  _setText('relFinCount', `${lista.length} registro${lista.length !== 1 ? 's' : ''}`);
  _setText('relFinTotal', formatCurrency(total));

  document.getElementById('relFinThead').innerHTML = thead;
  const tbody = document.getElementById('relFinBody');
  tbody.innerHTML = lista.length
    ? lista.map(rowFn).join('')
    : `<tr><td colspan="8" class="tbl-empty">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}

function relFinExportarCSV() {
  const tipo  = document.getElementById('relFinTipo')?.value || 'cobrancas';
  const tbody = document.getElementById('relFinBody');
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll('tr')).filter(tr => !tr.querySelector('.tbl-empty'));
  if (!rows.length) { toast('Nenhum dado para exportar.', 'error'); return; }

  const headers = Array.from(document.getElementById('relFinThead').querySelectorAll('th'))
    .map(th => celulaCSV(th.textContent.trim())).join(';');

  const lines = rows.map(tr =>
    Array.from(tr.querySelectorAll('td')).map(td => {
      return celulaCSV(td.textContent.trim());
    }).join(';')
  );

  const csv = [headers, ...lines].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), {
    href: url,
    download: `relatorio-${tipo}-${new Date().toISOString().slice(0,10)}.csv`,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('CSV exportado!');
}

function relFinExportarPDF() {
  const tipo      = document.getElementById('relFinTipo')?.value || 'cobrancas';
  const busca     = (document.getElementById('relFinBusca')?.value || '').toLowerCase();
  const fStatus   = document.getElementById('relFinStatus')?.value || '';
  const fCat      = document.getElementById('relFinCategoria')?.value || '';
  const fDe       = document.getElementById('relFinDe')?.value || '';
  const fAte      = document.getElementById('relFinAte')?.value || '';
  const tipoLabel = { cobrancas: 'Cobranças', contaspagar: 'Contas a Pagar', despesas: 'Despesas Reembolsáveis' }[tipo] || tipo;
  const empresa   = state.meuPerfil?.empresa_nome || 'Escritório';

  // Monta lista filtrada diretamente do state (não lê DOM)
  let lista = [], theadCols = [], rowFn;

  if (tipo === 'cobrancas') {
    lista = (state.cobrancas || []).filter(c => {
      if (!_noFluxoFinanceiro(c)) return false;
      const st = _statusCob(c);
      if (fStatus && st !== fStatus) return false;
      if (fCat && c.categoria !== fCat) return false;
      if (fDe  && (c.vencimento || '') < fDe)  return false;
      if (fAte && (c.vencimento || '') > fAte + '-31') return false;
      if (busca && !`${c.descricao} ${c.clienteNome}`.toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

    theadCols = ['Descrição', 'Cliente', 'Categoria', 'Vencimento', 'Valor', 'Status', 'Pago em'];
    rowFn = c => {
      const st = _statusCob(c);
      const stLabel = st === 'pago' ? 'Pago' : st === 'vencido' ? 'Vencido' : 'Pendente';
      const stColor = st === 'pago' ? '#1d8b60' : st === 'vencido' ? '#c0392b' : '#e07a17';
      return [
        c.descricao,
        c.clienteNome || '—',
        c.categoria || '—',
        c.vencimento ? formatDate(c.vencimento) : '—',
        formatCurrency(_valorFinanceiro(c)),
        { label: stLabel, color: stColor },
        c.dataPagamento ? formatDate(c.dataPagamento) : '—',
      ];
    };

  } else if (tipo === 'contaspagar') {
    lista = (state.contasPagar || []).filter(c => {
      if (!_noFluxoFinanceiro(c)) return false;
      const st = _statusCont(c);
      if (fStatus && st !== fStatus) return false;
      if (fCat && c.tipo !== fCat) return false;
      if (fDe  && (c.vencimento || '') < fDe)  return false;
      if (fAte && (c.vencimento || '') > fAte + '-31') return false;
      if (busca && !(c.descricao || '').toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''));

    theadCols = ['Descrição', 'Tipo', 'Vencimento', 'Valor', 'Status', 'Pago em'];
    rowFn = c => {
      const st = _statusCont(c);
      const stLabel = st === 'pago' ? 'Pago' : st === 'vencido' ? 'Vencido' : 'Pendente';
      const stColor = st === 'pago' ? '#1d8b60' : st === 'vencido' ? '#c0392b' : '#e07a17';
      return [
        c.descricao,
        c.tipo || '—',
        c.vencimento ? formatDate(c.vencimento) : '—',
        formatCurrency(_valorFinanceiro(c)),
        { label: stLabel, color: stColor },
        c.dataPagamento ? formatDate(c.dataPagamento) : '—',
      ];
    };

  } else {
    lista = (state.despesas || []).filter(d => {
      if (fStatus) { const stNorm = fStatus === 'pago' ? 'reembolsado' : fStatus; if (d.status !== stNorm) return false; }
      if (fCat && d.categoria !== fCat) return false;
      if (fDe  && (d.data || '') < fDe)  return false;
      if (fAte && (d.data || '') > fAte + '-31') return false;
      if (busca && !`${d.descricao} ${d.clienteNome}`.toLowerCase().includes(busca)) return false;
      return true;
    }).sort((a, b) => (b.data || '').localeCompare(a.data || ''));

    theadCols = ['Descrição', 'Cliente', 'Categoria', 'Data', 'Valor', 'Status'];
    rowFn = d => {
      const stLabel = d.status === 'reembolsado' ? 'Reembolsado' : 'Pendente';
      const stColor = d.status === 'reembolsado' ? '#1d8b60' : '#e07a17';
      return [
        d.descricao,
        d.clienteNome || '—',
        d.categoria || '—',
        d.data ? formatDate(d.data) : '—',
        formatCurrency(d.valor),
        { label: stLabel, color: stColor },
      ];
    };
  }

  if (!lista.length) { toast('Nenhum dado para exportar.', 'error'); return; }

  // Totalizadores
  const totalVal   = lista.reduce((s, r) => s + (_valorFinanceiro(r) || 0), 0);
  const pagosList  = lista.filter(r => r.status === 'pago' || r.status === 'reembolsado');
  const pendList   = lista.filter(r => r.status !== 'pago' && r.status !== 'reembolsado');
  const pagoVal    = pagosList.reduce((s, r) => s + (r.valorPago || r.valor || 0), 0);
  const pendVal    = pendList.reduce((s, r) => s + (_valorFinanceiro(r) || 0), 0);

  // Contexto dos filtros aplicados
  const filtros = [
    fStatus && `Status: ${fStatus}`,
    fCat    && `Categoria: ${fCat}`,
    fDe     && `De: ${formatDate(fDe)}`,
    fAte    && `Até: ${formatDate(fAte)}`,
    busca   && `Busca: "${busca}"`,
  ].filter(Boolean).join(' · ');

  const thead = theadCols.map(c => `<th>${escHtml(c)}</th>`).join('');
  const tbody = lista.map(r => {
    const cells = rowFn(r);
    return `<tr>${cells.map(c => typeof c === 'object' && c?.color ? `<td><span style="color:${c.color};font-weight:600">${escHtml(c.label)}</span></td>` : `<td>${escHtml(c ?? '—')}</td>`).join('')}</tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="pt-BR">
<head><meta charset="UTF-8"><title>Relatório ${escHtml(tipoLabel)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 11px; color: #222; margin: 24px; }
  h1 { font-size: 15px; margin: 0 0 2px; font-weight: 700; }
  .meta { font-size: 10px; color: #666; margin: 0 0 10px; }
  .filtros { font-size: 9px; color: #888; margin-bottom: 10px; }
  .totais { display: flex; gap: 0; margin-bottom: 14px; border: 1px solid #ddd; border-radius: 5px; overflow: hidden; }
  .tot-blk { flex: 1; padding: 8px 12px; background: #f9f9f9; border-right: 1px solid #ddd; }
  .tot-blk:last-child { border-right: none; }
  .tot-label { font-size: 8px; text-transform: uppercase; letter-spacing: .06em; color: #888; display: block; margin-bottom: 2px; }
  .tot-value { font-size: 13px; font-weight: 700; display: block; }
  .tot-count { font-size: 9px; color: #aaa; display: block; }
  .green { color: #1d8b60; }
  .orange { color: #e07a17; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th { background: #f0f0f0; text-align: left; padding: 5px 8px; font-size: 9px; text-transform: uppercase;
       letter-spacing: .04em; border-bottom: 2px solid #ccc; white-space: nowrap; }
  td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: middle; font-size: 10px; }
  tr:nth-child(even) td { background: #fafafa; }
  tr:last-child td { border-bottom: none; }
  @media print { body { margin: 10px; } @page { size: A4 landscape; margin: 12mm; } }
</style></head>
<body>
<h1>Relatório de ${escHtml(tipoLabel)}</h1>
<p class="meta">${escHtml(empresa)} · Gerado em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')} · ${lista.length} registro${lista.length !== 1 ? 's' : ''}</p>
${filtros ? `<p class="filtros">Filtros: ${escHtml(filtros)}</p>` : ''}
<div class="totais">
  <div class="tot-blk">
    <span class="tot-label">Total</span>
    <span class="tot-value">${formatCurrency(totalVal)}</span>
    <span class="tot-count">${lista.length} registros</span>
  </div>
  <div class="tot-blk">
    <span class="tot-label">Pago / Recebido</span>
    <span class="tot-value green">${formatCurrency(pagoVal)}</span>
    <span class="tot-count">${pagosList.length} baixa${pagosList.length !== 1 ? 's' : ''}</span>
  </div>
  <div class="tot-blk">
    <span class="tot-label">Pendente</span>
    <span class="tot-value orange">${formatCurrency(pendVal)}</span>
    <span class="tot-count">${pendList.length} pendente${pendList.length !== 1 ? 's' : ''}</span>
  </div>
</div>
<table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
<script>window.print();<\/script>
</body></html>`;

  const w = window.open('', '_blank', 'width=1000,height=750');
  if (!w) { toast('Permita abrir a janela de impressão neste navegador.', 'error'); return; }
  w.document.write(html);
  w.document.close();
}
