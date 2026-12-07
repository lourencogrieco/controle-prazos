// ──────────────────────────────────────────────────────────────────────
// CRUD — ÁREAS JURÍDICAS
// ──────────────────────────────────────────────────────────────────────
function renderListaAreas() {
  const el = document.getElementById('listaAreas');
  if (!state.areas.length) {
    el.innerHTML = '<p style="color:var(--mu);font-size:var(--text-sm)">Nenhuma área cadastrada.</p>';
    return;
  }
  el.innerHTML = `<table style="width:100%;border-collapse:collapse">
    <tbody>${state.areas.map(a => `
      <tr>
        <td style="padding:6px 8px;font-size:.875rem;font-weight:600">${escHtml(a.nome)}</td>
        <td style="padding:6px 4px;text-align:right">
          <button onclick="excluirArea('${escAttr(a.id)}')" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:.9rem" title="Excluir">✕</button>
        </td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function abrirModalAreas() {
  renderListaAreas();
  document.getElementById('modalAreas').classList.add('open');
}

function fecharModalAreas() {
  document.getElementById('modalAreas').classList.remove('open');
  document.getElementById('novaAreaForm').reset();
  popularDropdownAreas();
}

document.getElementById('btnGerenciarAreas').addEventListener('click', abrirModalAreas);
document.getElementById('fecharAreas').addEventListener('click', fecharModalAreas);
document.getElementById('modalAreas').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalAreas();
});

document.getElementById('novaAreaForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nome = document.getElementById('areaNome').value.trim();
  if (state.areas.some(a => a.nome.toLowerCase() === nome.toLowerCase())) {
    toast('Área já existe', 'error'); return;
  }
  const obj = { id: uid(), empresa_id: state.empresaId, nome, ordem: state.areas.length + 1 };
  const { error } = await db.from('areas_juridicas').insert(obj);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  _cacheInvalidar(`lhub_areas_${state.empresaId}`);
  toast('Área adicionada');
  e.target.reset();
  state.areas.push(dbParaArea(obj));
  renderListaAreas();
  popularDropdownAreas();
  // Atualiza select de área no modal de tipos
  const tipoAreaSel = document.getElementById('tipoArea');
  if (tipoAreaSel) popularSelectAreaTipos();
});

async function excluirArea(id) {
  const usada = state.tiposPasta.some(t => t.areaId === id);
  if (usada) { toast('Remova os tipos desta área antes de excluí-la', 'error'); return; }
  if (!confirm('Excluir esta área?')) return;
  const { error } = await db.from('areas_juridicas').delete().eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  _cacheInvalidar(`lhub_areas_${state.empresaId}`);
  state.areas = state.areas.filter(a => a.id !== id);
  renderListaAreas();
  popularDropdownAreas();
  toast('Área excluída');
}

// ──────────────────────────────────────────────────────────────────────
// CRUD — TIPOS DE PASTA
// ──────────────────────────────────────────────────────────────────────
function popularSelectAreaTipos() {
  const sel = document.getElementById('tipoArea');
  if (!sel) return;
  sel.innerHTML = '<option value="">Selecionar área…</option>' +
    state.areas.map(a => `<option value="${escAttr(a.id)}">${escHtml(a.nome)}</option>`).join('');
}

function renderListaTipos() {
  const el = document.getElementById('listaTiposPasta');
  if (!state.tiposPasta.length) {
    el.innerHTML = '<p style="color:var(--mu);font-size:var(--text-sm)">Nenhum tipo cadastrado.</p>';
    return;
  }
  const areaNome = id => state.areas.find(a => a.id === id)?.nome || '—';
  el.innerHTML = `<table style="width:100%;border-collapse:collapse">
    <thead><tr>
      <th style="text-align:left;padding:4px 8px;font-size:.7rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Área</th>
      <th style="text-align:left;padding:4px 8px;font-size:.7rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Cód.</th>
      <th style="text-align:left;padding:4px 8px;font-size:.7rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Nome</th>
      <th style="width:36px;border-bottom:1px solid var(--br)"></th>
    </tr></thead>
    <tbody>${state.tiposPasta.map(t => `
      <tr>
        <td style="padding:6px 8px;font-size:.78rem;color:var(--mu)">${escHtml(areaNome(t.areaId))}</td>
        <td style="padding:6px 8px;font-weight:700;font-family:'IBM Plex Mono',monospace;font-size:.82rem">${escHtml(t.codigo)}</td>
        <td style="padding:6px 8px;font-size:.875rem">${escHtml(t.nome)}</td>
        <td style="padding:6px 8px">
          <button onclick="excluirTipoPasta('${escAttr(t.id)}')" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:.9rem" title="Excluir">✕</button>
        </td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function abrirModalTiposPasta() {
  popularSelectAreaTipos();
  renderListaTipos();
  document.getElementById('modalTiposPasta').classList.add('open');
}

function fecharModalTiposPasta() {
  document.getElementById('modalTiposPasta').classList.remove('open');
  document.getElementById('novoTipoForm').reset();
}

document.getElementById('btnGerenciarTipos').addEventListener('click', abrirModalTiposPasta);
document.getElementById('fecharTiposPasta').addEventListener('click', fecharModalTiposPasta);
document.getElementById('modalTiposPasta').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalTiposPasta();
});

document.getElementById('novoTipoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.submitter || e.target.querySelector('button[type="submit"]');
  const areaId = document.getElementById('tipoArea').value;
  const codigo = Number(document.getElementById('tipoCodigo').value);
  const nome   = document.getElementById('tipoNome').value.trim();

  if (!areaId || !codigo || !nome) {
    toast('Preencha área, código e nome do tipo.', 'error'); return;
  }
  if (state.tiposPasta.some(t => t.areaId === areaId && t.codigo === codigo)) {
    toast(`Código ${codigo} já existe nesta área`, 'error'); return;
  }
  if (!state.empresaId) {
    toast('Sessão sem empresa vinculada. Recarregue a página e tente novamente.', 'error'); return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Adicionando…'; }
  try {
    const obj = { id: uid(), empresa_id: state.empresaId, codigo, nome, area_id: areaId };
    const { error } = await db.from('tipos_pasta').insert(obj);
    if (error) {
      console.warn('[tipos_pasta] erro ao inserir:', error);
      toast('Erro: ' + error.message, 'error'); return;
    }
    _cacheInvalidar(`lhub_tipos_${state.empresaId}`);
    toast('Tipo adicionado');
    e.target.reset();
    state.tiposPasta.push(dbParaTipoPasta(obj));
    state.tiposPasta.sort((a, b) => (a.areaId || '').localeCompare(b.areaId || '') || a.codigo - b.codigo);
    renderListaTipos();
    popularDropdownTipos();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Adicionar'; }
  }
});

async function excluirTipoPasta(id) {
  if (!confirm('Excluir este tipo de pasta?')) return;
  const { error } = await db.from('tipos_pasta').delete().eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  _cacheInvalidar(`lhub_tipos_${state.empresaId}`);
  state.tiposPasta = state.tiposPasta.filter(t => t.id !== id);
  renderListaTipos();
  popularDropdownTipos();
  toast('Tipo excluído');
}

