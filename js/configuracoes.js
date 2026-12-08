// Configurações gerais, equipe/perfis e auditoria.
// Cadastros, clientes, tema e modelos ficam em js/configuracoes/.
// ──────────────────────────────────────────────────────────────────────
// CONFIGURAÇÕES (view)
// ──────────────────────────────────────────────────────────────────────
async function renderConfiguracoes() {
  const operacional = state.meuPerfil?.perfil === 'advogado' && state.meuPerfil.acesso_cadastros;
  document.querySelectorAll('[data-config-administrativa]').forEach(el=>{el.hidden=Boolean(operacional);});
  if (operacional) { renderModelosDocumentos(); return; }
  // Preenche áreas no select do modal
  const selArea = document.getElementById('convArea');
  if (selArea && state.areas?.length) {
    selArea.innerHTML = '<option value="">— Todas as áreas —</option>' +
      state.areas.map(a => `<option value="${a.id}">${a.nome}</option>`).join('');
  }

  // PJe nomes e OABs
  const ta = document.getElementById('cfgPjeNomes');
  const taOabs = document.getElementById('cfgPjeOabs');
  const termosPje = Array.isArray(state.pjeConfig?.nomes) ? state.pjeConfig.nomes : [];
  if (ta) ta.value = termosPje.filter(t => !pareceOabBuscaPJe(t)).join('\n');
  if (taOabs) taOabs.value = termosPje.filter(pareceOabBuscaPJe).join('\n');

  // Usuários
  const [{ data: usuarios, error: usuariosError }, { data: convites, error: convitesError }] = await Promise.all([
    db.from('usuarios_empresa')
      .select('id, nome, perfil, area_id')
      .eq('empresa_id', state.empresaId)
      .order('nome'),
    db.from('convites_empresa')
      .select('id, nome, email, perfil, area_id, usado_em')
      .eq('empresa_id', state.empresaId)
      .is('usado_em', null)
      .not('email', 'is', null)
      .order('created_at'),
  ]);

  if (usuariosError || convitesError) {
    toast('Erro ao carregar usuários e convites: ' + (usuariosError || convitesError).message, 'error');
  }

  const tbody = document.getElementById('tbodyUsuarios');
  if (!tbody) return;
  if (!usuarios?.length && !convites?.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--mu);padding:20px">Nenhum usuário</td></tr>`;
    return;
  }
  const linhasUsuarios = (usuarios || []).map(u => {
    const perfil    = PERFIS_LABEL[u.perfil] || u.perfil || '—';
    const areaNome  = state.areas.find(a => a.id === u.area_id)?.nome || '—';
    const id = escAttr(u.id);
    return `<tr>
      <td>${escHtml(u.nome || '—')}</td>
      <td><span class="badge-perfil badge-perfil--${escAttr(u.perfil || '')}">${escHtml(perfil)}</span></td>
      <td style="font-size:.78rem;color:var(--mu)">${escHtml(areaNome)}</td>
      <td><button class="btn-icon-sm" onclick="editarPerfil('${id}')">✎</button></td>
    </tr>`;
  });
  const linhasConvites = (convites || []).map(c => {
    const perfil = PERFIS_LABEL[c.perfil] || c.perfil || '—';
    const areaNome = state.areas.find(a => a.id === c.area_id)?.nome || '—';
    return `<tr>
      <td>${escHtml(c.nome || c.email)} <span class="status-pill status-pill--warn">Convite pendente</span><br><small>${escHtml(c.email)}</small></td>
      <td><span class="badge-perfil badge-perfil--${escAttr(c.perfil || '')}">${escHtml(perfil)}</span></td>
      <td style="font-size:.78rem;color:var(--mu)">${escHtml(areaNome)}</td>
      <td></td>
    </tr>`;
  });
  tbody.innerHTML = [...linhasUsuarios, ...linhasConvites].join('');

  // Carrega audit log (admins/socios apenas)
  renderModelosDocumentos();
  renderAuditLog();
}

function normalizarOabBuscaPJe(valor) {
  const raw = String(valor || '').trim().toUpperCase();
  if (!raw) return '';
  const semPrefixo = raw.replace(/^OAB\s*/i, '').replace(/[.\-\s]/g, '');
  const matchUfPrimeiro = semPrefixo.match(/^([A-Z]{2})(\d{3,})$/);
  if (matchUfPrimeiro) return `${matchUfPrimeiro[1]}${matchUfPrimeiro[2]}`;
  const matchNumeroPrimeiro = semPrefixo.match(/^(\d{3,})\/?([A-Z]{2})$/);
  if (matchNumeroPrimeiro) return `${matchNumeroPrimeiro[2]}${matchNumeroPrimeiro[1]}`;
  return semPrefixo;
}

function pareceOabBuscaPJe(valor) {
  return /^[A-Z]{2}\d{3,}$/.test(normalizarOabBuscaPJe(valor));
}

async function salvarPjeConfig() {
  const ta = document.getElementById('cfgPjeNomes');
  const taOabs = document.getElementById('cfgPjeOabs');
  const nomes = ta.value.split('\n').map(n => n.trim()).filter(Boolean);
  const oabs = (taOabs?.value || '').split('\n').map(normalizarOabBuscaPJe).filter(Boolean);
  const termos = [...new Set([...nomes, ...oabs])];
  if (!termos.length) { toast('Informe ao menos um nome ou OAB.', 'error'); return; }
  const payload = {
    empresa_id: state.empresaId,
    nomes: termos,
    ativo: true,
  };
  const { error } = await db.from('pje_config')
    .upsert(payload, { onConflict: 'empresa_id' });
  if (error) { toast('Erro ao salvar: ' + error.message, 'error'); return; }
  state.pjeConfig = { ...(state.pjeConfig || {}), ...payload };
  toast('Configuração PJe salva!');
}

function abrirModalConvidarUsuario() {
  document.getElementById('modalConvidarUsuario').classList.add('open');
}
function fecharModalConvidarUsuario() {
  document.getElementById('modalConvidarUsuario').classList.remove('open');
  document.getElementById('convNome').value = '';
  document.getElementById('convEmail').value = '';
}

async function convidarUsuario() {
  const nome   = document.getElementById('convNome').value.trim();
  const email  = document.getElementById('convEmail').value.trim();
  const perfil = document.getElementById('convPerfil').value;
  const areaId = document.getElementById('convArea').value || null;
  if (!nome || !email) { toast('Preencha nome e e-mail.', 'error'); return; }

  const { data, error } = await db.functions.invoke('convidar-usuario', {
    body: {
      empresa_id: state.empresaId,
      nome,
      email,
      perfil,
      area_id: areaId,
    },
  });
  if (error || !data?.ok) {
    let mensagem = data?.error || error?.message || 'Não foi possível enviar o convite.';
    if (error?.context && typeof error.context.json === 'function') {
      try { mensagem = (await error.context.json())?.error || mensagem; } catch { /* resposta sem JSON */ }
    }
    toast('Erro ao convidar: ' + mensagem, 'error');
    return;
  }
  toast(data.message || `Convite enviado para ${email}.`);
  fecharModalConvidarUsuario();
  renderConfiguracoes();
}

function editarPerfil(userId, perfilAtual, nome) {
  const usuario = state.usuarios.find(u => u.id === userId);
  document.getElementById('editPerfilUserId').value = userId;
  document.getElementById('editPerfilNome').textContent = nome || usuario?.nome || userId;
  document.getElementById('editPerfilSelect').value = perfilAtual || usuario?.perfil || 'advogado';
  document.getElementById('modalEditarPerfil').classList.add('open');
}

async function salvarEdicaoPerfil() {
  const userId = document.getElementById('editPerfilUserId').value;
  const perfil = document.getElementById('editPerfilSelect').value;
  if (!userId || userId === 'undefined') {
    toast('ID do usuário inválido — recarregue a página.', 'error');
    return;
  }
  const { error } = await db.rpc('update_user_perfil', { p_id: userId, p_perfil: perfil });
  if (error) { toast('Erro: ' + error.message, 'error'); return; }
  document.getElementById('modalEditarPerfil').classList.remove('open');
  toast('Perfil atualizado!');
  renderConfiguracoes();
}

// ──────────────────────────────────────────────────────────────────────
// LOG DE AUDITORIA — visível apenas para perfis admin/socio
// ──────────────────────────────────────────────────────────────────────
const PERFIS_PODE_VER_AUDIT = new Set(['socio_fundador', 'socio', 'controller', 'coordenador']);

async function renderAuditLog() {
  const container = document.getElementById('auditLogContainer');
  if (!container) return;

  const perfil = state.meuPerfil?.perfil || '';
  if (!PERFIS_PODE_VER_AUDIT.has(perfil)) {
    container.closest('.cfg-card').style.display = 'none';
    return;
  }
  container.closest('.cfg-card').style.display = '';

  container.innerHTML = '<p style="color:var(--mu);font-size:.8rem;padding:8px 0">Carregando…</p>';

  const { data, error } = await db
    .from('audit_log')
    .select('acao,tabela,descricao,usuario_nome,criado_em')
    .eq('empresa_id', state.empresaId)
    .order('criado_em', { ascending: false })
    .limit(100);

  if (error) {
    container.innerHTML = `<p style="color:var(--danger);font-size:.8rem">${escHtml(error.message)}</p>`;
    return;
  }
  if (!data?.length) {
    container.innerHTML = '<p style="color:var(--mu);font-size:.8rem;padding:8px 0">Nenhum registro ainda.</p>';
    return;
  }

  const acaoBadge = a => {
    const map = { criar: ['#dcfce7','#166534','Criar'], editar: ['#dbeafe','#1e3a8a','Editar'], excluir: ['#fee2e2','#7f1d1d','Excluir'] };
    const [bg, cor, label] = map[a] || ['#f3f4f6','#374151', a];
    return `<span style="display:inline-block;padding:1px 7px;border-radius:9999px;font-size:.68rem;font-weight:700;background:${bg};color:${cor}">${escHtml(label)}</span>`;
  };

  const tabelaLabel = t => ({ prazos_lhub: 'Prazo', tarefas_lhub: 'Tarefa', pastas: 'Pasta' }[t] || t);

  container.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:.8rem">
      <thead>
        <tr style="border-bottom:1px solid var(--br)">
          <th style="padding:6px 8px;text-align:left;color:var(--mu);font-size:.68rem;text-transform:uppercase">Quando</th>
          <th style="padding:6px 8px;text-align:left;color:var(--mu);font-size:.68rem;text-transform:uppercase">Usuário</th>
          <th style="padding:6px 8px;text-align:left;color:var(--mu);font-size:.68rem;text-transform:uppercase">Ação</th>
          <th style="padding:6px 8px;text-align:left;color:var(--mu);font-size:.68rem;text-transform:uppercase">Módulo</th>
          <th style="padding:6px 8px;text-align:left;color:var(--mu);font-size:.68rem;text-transform:uppercase">Descrição</th>
        </tr>
      </thead>
      <tbody>
        ${data.map(r => {
          const dt = new Date(r.criado_em);
          const quando = dt.toLocaleDateString('pt-BR') + ' ' + dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          return `<tr style="border-bottom:1px solid var(--br)">
            <td style="padding:7px 8px;white-space:nowrap;font-family:'IBM Plex Mono',monospace;color:var(--mu)">${escHtml(quando)}</td>
            <td style="padding:7px 8px;font-weight:600">${escHtml(r.usuario_nome || '—')}</td>
            <td style="padding:7px 8px">${acaoBadge(r.acao)}</td>
            <td style="padding:7px 8px;color:var(--mu)">${escHtml(tabelaLabel(r.tabela))}</td>
            <td style="padding:7px 8px;color:var(--fg)">${escHtml(r.descricao || '—')}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}
