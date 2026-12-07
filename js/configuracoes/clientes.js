// ──────────────────────────────────────────────────────────────────────
// CRUD — CLIENTES
// ──────────────────────────────────────────────────────────────────────
function popularDatalistVinculos() {
  const vinculos = [...new Set(state.clientes.map(c => c.vinculo).filter(Boolean))].sort();
  const html = vinculos.map(v => `<option value="${escAttr(v)}">`).join('');
  const dl1 = document.getElementById('listaVinculos');
  if (dl1) dl1.innerHTML = html;
  const dl2 = document.getElementById('listaVinculosRel');
  if (dl2) dl2.innerHTML = html;
}

function abrirModalNovoCliente(contexto, cliente) {
  const g = id => document.getElementById(id);
  g('clienteId').value   = cliente?.id || '';
  g('cNome').value       = cliente?.nome || '';
  const radio = document.querySelector(`input[name="cTipo"][value="${cliente?.tipo || 'PJ'}"]`);
  if (radio) radio.checked = true;
  g('cCpfCnpj').value    = cliente?.cpfCnpj || '';
  g('cTelefone').value   = cliente?.telefone || '';
  g('cEmail').value      = cliente?.email || '';
  if (g('cRua'))         g('cRua').value         = cliente?.rua || '';
  if (g('cNumero'))      g('cNumero').value       = cliente?.numero || '';
  if (g('cComplemento')) g('cComplemento').value  = cliente?.complemento || '';
  if (g('cBairro'))      g('cBairro').value       = cliente?.bairro || '';
  if (g('cCep'))         g('cCep').value          = cliente?.cep || '';
  if (g('cCidade'))      g('cCidade').value       = cliente?.cidade || '';
  if (g('cEstado'))      g('cEstado').value       = cliente?.estado || '';
  if (g('cVinculo'))     g('cVinculo').value      = cliente?.vinculo || '';
  popularDatalistVinculos();
  g('tituloClienteModal').textContent = cliente ? 'Editar Cliente' : 'Novo Cliente';
  g('_clienteContexto').value = contexto || '';
  g('modalNovoCliente').classList.add('open');
}

function fecharModalNovoCliente() {
  document.getElementById('modalNovoCliente').classList.remove('open');
  document.getElementById('novoClienteForm').reset();
}

document.getElementById('btnNovoClientePasta').addEventListener('click', () => abrirModalNovoCliente('pasta'));
document.getElementById('fecharNovoCliente').addEventListener('click', fecharModalNovoCliente);
document.getElementById('btnCancelarCliente').addEventListener('click', fecharModalNovoCliente);
document.getElementById('modalNovoCliente').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalNovoCliente();
});

document.getElementById('novoClienteForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnSalvarCliente');
  btn.disabled = true; btn.textContent = 'Salvando…';

  try {
    const g = id => document.getElementById(id);
    const existingId = g('clienteId')?.value || '';
    const tipoChecked = document.querySelector('input[name="cTipo"]:checked');
    if (!tipoChecked) { toast('Selecione o tipo (PF ou PJ).', 'error'); return; }
    const obj = {
      id:          existingId || uid(),
      empresa_id:  state.empresaId,
      nome:        g('cNome').value.trim().toUpperCase(),
      tipo:        tipoChecked.value,
      cpf_cnpj:    g('cCpfCnpj')?.value?.trim() || null,
      telefone:    g('cTelefone')?.value?.trim() || null,
      email:       g('cEmail')?.value?.trim() || null,
      rua:         g('cRua')?.value?.trim() || null,
      numero:      g('cNumero')?.value?.trim() || null,
      complemento: g('cComplemento')?.value?.trim() || null,
      bairro:      g('cBairro')?.value?.trim() || null,
      cep:         g('cCep')?.value?.trim() || null,
      cidade:      g('cCidade')?.value?.trim() || null,
      estado:      g('cEstado')?.value || null,
      vinculo:     g('cVinculo')?.value?.trim() || null,
    };

    const { error } = await salvarRegistroEmpresa('clientes_lhub', obj, existingId, 'Sem resposta do banco em 12s. Verifique as políticas RLS da tabela clientes_lhub.');
    if (error) { toast('Erro: ' + error.message, 'error'); return; }

    if (existingId) {
      const idx = state.clientes.findIndex(c => c.id === existingId);
      if (idx !== -1) state.clientes[idx] = dbParaCliente(obj);
    } else {
      state.clientes.push(dbParaCliente(obj));
    }
    state.clientes.sort((a, b) => a.nome.localeCompare(b.nome));
    popularDropdownClientes();
    if (document.getElementById('listaClientes')) renderListaClientes();

    const ctx = g('_clienteContexto')?.value;
    fecharModalNovoCliente();
    toast(existingId ? 'Cliente atualizado' : 'Cliente cadastrado');

    if (ctx === 'pasta') {
      // Adiciona o novo cliente como chip no picker da pasta
      const chipsEl = document.querySelector('#pastaClientePicker .resp-chips');
      if (chipsEl && !Array.from(chipsEl.querySelectorAll('.resp-chip')).some(c => c.dataset.nome === obj.nome)) {
        chipsEl.insertAdjacentHTML('beforeend', _respChipHTML(obj.nome));
      }
      // Remove do dropdown para evitar duplicata
      const addSel = document.querySelector('#pastaClientePicker .resp-add-select');
      addSel?.querySelector(`option[value="${CSS.escape(obj.nome)}"]`)?.remove();
    } else if (ctx === 'gerenciar') {
      abrirModalGerenciarClientes();
    }
  } catch (err) {
    toast('Erro inesperado: ' + err.message, 'error');
    console.error('[cliente] exception:', err);
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar Cliente';
  }
});

// ──────────────────────────────────────────────────────────────────────
// GERENCIAR CLIENTES
// ──────────────────────────────────────────────────────────────────────
let clientesPagAtual = 1;
let clientesLinhas = 10;
let _clientesListSeq = 0;

async function carregarClientesPagina() {
  const busca = postgrestIlikeTerm(document.getElementById('buscaClientesGerenciar')?.value || '');
  const inicio = (clientesPagAtual - 1) * clientesLinhas;
  let query = db.from('clientes_lhub')
    .select('*', { count: 'exact' })
    .eq('empresa_id', state.empresaId)
    .order('nome');

  if (busca) {
    const like = `%${busca}%`;
    query = query.or([
      `nome.ilike.${like}`,
      `cpf_cnpj.ilike.${like}`,
      `telefone.ilike.${like}`,
      `cidade.ilike.${like}`,
      `email.ilike.${like}`,
      `vinculo.ilike.${like}`,
    ].join(','));
  }

  const { data, count, error } = await query.range(inicio, inicio + clientesLinhas - 1);
  if (error) throw error;
  const lista = (data || []).map(dbParaCliente);
  return { lista, total: count ?? lista.length };
}

async function renderListaClientes() {
  const seq = ++_clientesListSeq;
  const empresaId = state.empresaId;
  const el = document.getElementById('listaClientes');
  if (!el) return;
  el.innerHTML = '<p style="color:var(--mu);font-size:var(--text-sm);padding:8px 0">Carregando clientes…</p>';

  let clientes = [];
  let total = 0;
  try {
    ({ lista: clientes, total } = await carregarClientesPagina());
  } catch (err) {
    if (seq !== _clientesListSeq || empresaId !== state.empresaId) return;
    el.innerHTML = `<p style="color:var(--danger);font-size:var(--text-sm);padding:8px 0">Erro ao carregar clientes: ${escHtml(err.message)}</p>`;
    return;
  }
  if (seq !== _clientesListSeq || empresaId !== state.empresaId) return;
  // Descartar respostas antigas antes de atualizar também os cadastros em memória.
  clientes.forEach(c => _stateUpsert(state.clientes, c));
  state.clientes.sort((a, b) => a.nome.localeCompare(b.nome));

  const pages = Math.max(1, Math.ceil(total / clientesLinhas));
  if (clientesPagAtual > pages) {
    clientesPagAtual = pages;
    renderListaClientes();
    return;
  }
  const inicio = (clientesPagAtual - 1) * clientesLinhas;
  const fim = Math.min(inicio + clientesLinhas, total);
  const info = document.getElementById('clientesPaginacaoInfo');
  if (info) info.textContent = total ? `Exibindo ${inicio + 1} - ${fim} de ${total}` : '0 registros';
  const pgSel = document.getElementById('clientesPagina');
  if (pgSel) {
    pgSel.innerHTML = Array.from({ length: pages }, (_, i) =>
      `<option value="${i + 1}" ${i + 1 === clientesPagAtual ? 'selected' : ''}>${i + 1}</option>`
    ).join('');
  }
  const totalPg = document.getElementById('clientesTotalPaginas');
  if (totalPg) totalPg.textContent = `de ${pages}`;
  const btnAnt = document.getElementById('clientesPgAnterior');
  const btnProx = document.getElementById('clientesPgProxima');
  if (btnAnt) btnAnt.disabled = clientesPagAtual <= 1;
  if (btnProx) btnProx.disabled = clientesPagAtual >= pages;

  if (!clientes.length) {
    el.innerHTML = '<p style="color:var(--mu);font-size:var(--text-sm);padding:8px 0">Nenhum cliente cadastrado.</p>';
    return;
  }
  el.innerHTML = `<table style="width:100%;border-collapse:collapse">
    <thead><tr>
      <th style="text-align:left;padding:5px 8px;font-size:.68rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Nome</th>
      <th style="text-align:left;padding:5px 8px;font-size:.68rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Tipo</th>
      <th style="text-align:left;padding:5px 8px;font-size:.68rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Telefone</th>
      <th style="text-align:left;padding:5px 8px;font-size:.68rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Cidade</th>
      <th style="text-align:left;padding:5px 8px;font-size:.68rem;color:var(--mu);font-family:'IBM Plex Mono',monospace;text-transform:uppercase;border-bottom:1px solid var(--br)">Vínculo</th>
      <th style="width:72px;border-bottom:1px solid var(--br)"></th>
    </tr></thead>
    <tbody>${clientes.map(c => `
      <tr>
        <td style="padding:6px 8px;font-size:.82rem;font-weight:600">${escHtml(c.nome)}</td>
        <td style="padding:6px 8px;font-size:.78rem;color:var(--mu)">${escHtml(c.tipo)}</td>
        <td style="padding:6px 8px;font-size:.78rem;color:var(--mu)">${escHtml(c.telefone || '—')}</td>
        <td style="padding:6px 8px;font-size:.78rem;color:var(--mu)">${escHtml(c.cidade || '—')}</td>
        <td style="padding:6px 8px;font-size:.78rem;color:var(--mu)">${escHtml(c.vinculo || '—')}</td>
        <td style="padding:6px 8px;display:flex;gap:6px">
          <button onclick="editarCliente('${escAttr(c.id)}')" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:.85rem" title="Editar">✎</button>
          <button onclick="excluirCliente('${escAttr(c.id)}')" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:.85rem" title="Excluir">✕</button>
        </td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function editarCliente(id) {
  const c = state.clientes.find(x => x.id === id);
  if (!c) return;
  document.getElementById('modalGerenciarClientes').classList.remove('open');
  abrirModalNovoCliente('gerenciar', c);
}

async function excluirCliente(id) {
  if (!confirm('Excluir este cliente?')) return;
  const { error } = await db.from('clientes_lhub').delete().eq('id', id).eq('empresa_id', state.empresaId);
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  state.clientes = state.clientes.filter(c => c.id !== id);
  popularDropdownClientes();
  renderListaClientes();
  toast('Cliente excluído');
}

function abrirModalGerenciarClientes() {
  renderListaClientes();
  document.getElementById('modalGerenciarClientes').classList.add('open');
}

function fecharModalGerenciarClientes() {
  document.getElementById('modalGerenciarClientes').classList.remove('open');
}
document.getElementById('modalGerenciarClientes').addEventListener('click', e => {
  if (e.target === e.currentTarget) fecharModalGerenciarClientes();
});
document.getElementById('buscaClientesGerenciar')?.addEventListener('input', () => {
  clientesPagAtual = 1;
  renderListaClientes();
});
document.getElementById('clientesLinhasPorPagina')?.addEventListener('change', e => {
  clientesLinhas = Number(e.target.value) || 10;
  clientesPagAtual = 1;
  renderListaClientes();
});
document.getElementById('clientesPagina')?.addEventListener('change', e => {
  clientesPagAtual = Number(e.target.value) || 1;
  renderListaClientes();
});
document.getElementById('clientesPgAnterior')?.addEventListener('click', () => {
  if (clientesPagAtual > 1) {
    clientesPagAtual--;
    renderListaClientes();
  }
});
document.getElementById('clientesPgProxima')?.addEventListener('click', () => {
  clientesPagAtual++;
  renderListaClientes();
});

