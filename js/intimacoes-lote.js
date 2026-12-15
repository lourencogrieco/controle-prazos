// A baixa altera apenas o status da intimação, pelo mesmo caminho da ação individual.
async function gravarStatusIntimacao(id, status) {
  const {data, error} = await db.rpc('atualizar_status_intimacao', {
    p_intimacao_id: id, p_status: status
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row || !mesmoIdIntimacao(row.id, id) || row.status_lhub !== status)
    throw new Error(error?.message || 'Atualização não confirmada.');
  return row;
}

const loteIntimacoes = (() => {
  const tabela = document.getElementById('tabelaIntimacoes');
  const todos = document.getElementById('selecionarIntimacoes');
  const barra = document.getElementById('acoesLoteIntimacoes');
  const abrir = document.getElementById('baixarIntimacoes');
  const limpar = document.getElementById('limparLoteIntimacoes');
  const modal = document.getElementById('confirmarLoteIntimacoes');
  const confirmar = modal.querySelector('[data-confirmar]');
  const cancelar = modal.querySelector('[data-cancelar]');
  const aviso = modal.querySelector('[role=status]');
  const selecao = new Set();
  let contexto, pagina = [], revisao = [], ocupado = false;

  function pendente(i) {
    return i && (i.status || 'pendente') === 'pendente' && !i.arquivoPessoal;
  }

  function campo(i) {
    return pendente(i) ? '<input type="checkbox" data-lote="' + escAttr(i.id) +
      '" aria-label="Selecionar intimação ' + escAttr(i.processo || i.id) + '">' : '';
  }

  function atualizar() {
    const n = selecao.size;
    barra.hidden = !pagina.length;
    todos.disabled = ocupado || !pagina.length;
    todos.checked = n > 0 && n === pagina.length;
    todos.indeterminate = n > 0 && n < pagina.length;
    abrir.disabled = ocupado || !n;
    limpar.hidden = !n || ocupado;
    document.getElementById('contagemIntimacoes').textContent = n
      ? n + (n === 1 ? ' selecionada' : ' selecionadas') + ' nesta página'
      : 'Selecione as intimações pendentes nesta página.';
    tabela.querySelectorAll('[data-lote]').forEach(box => {
      box.checked = selecao.has(box.dataset.lote);
      box.disabled = ocupado;
      box.closest('tr').classList.toggle('int-selecionada', box.checked);
    });
  }

  function montar(itens, filtro, numero) {
    const chave = JSON.stringify([filtro, numero]);
    if (chave !== contexto) selecao.clear();
    contexto = chave;
    pagina = itens.filter(pendente);
    const ids = new Set(pagina.map(i => String(i.id)));
    for (const id of selecao) if (!ids.has(id)) selecao.delete(id);
    atualizar();
  }

  tabela.addEventListener('change', e => {
    const id = e.target.dataset.lote;
    if (!id || ocupado) return;
    if (e.target.checked) selecao.add(id);
    else selecao.delete(id);
    atualizar();
  });
  todos.onchange = () => {
    selecao.clear();
    if (todos.checked) for (const i of pagina) selecao.add(String(i.id));
    atualizar();
  };
  limpar.onclick = () => { selecao.clear(); atualizar(); };
  cancelar.onclick = () => modal.close();
  modal.oncancel = e => { if (ocupado) e.preventDefault(); };

  abrir.onclick = () => {
    if (ocupado || !selecao.size) return;
    revisao = pagina.filter(i => selecao.has(String(i.id))).map(i => ({...i}));
    aviso.textContent = '';
    confirmar.hidden = false;
    cancelar.textContent = 'Cancelar';
    confirmar.textContent = 'Confirmar baixa (' + revisao.length + ')';
    modal.querySelector('ol').replaceChildren(...revisao.map(i => {
      const li = document.createElement('li');
      li.textContent = [i.processo || i.id, formatDate(i.dataPublicacao), i.tipoDocumento,
        i.conferirPrazo ? 'Conferir prazo' : ''].filter(Boolean).join(' · ');
      return li;
    }));
    modal.showModal();
  };

  async function baixar(i, sessao) {
    const id = String(i.id);
    const atual = intimacaoPorId(id);
    if (!pendente(atual) || atual.texto !== i.texto || atual.processo !== i.processo) return false;
    if (atual.soVps && !await prepararRegistroDaIntimacao(atual)) return false;
    if (sessao !== sessaoAtual()) return false;
    // Outro usuário pode ter tratado o ato enquanto o diálogo estava aberto.
    const {data, error} = await db.from('intimacoes_da_caixa').select('*')
      .eq('empresa_id',state.empresaId).eq('id',id).single();
    if (error || !data || !mesmoIdIntimacao(data.id,id) || sessao !== sessaoAtual()) return false;
    const recebido = dbParaIntimacao(data);
    _stateUpsert(state.intimacoes, recebido);
    if (!pendente(recebido) || !pendente(intimacaoPorId(id)) || (recebido.texto || '') !== (i.texto || '')) return false;
    await gravarStatusIntimacao(id, 'cumprida');
    if (sessao !== sessaoAtual()) return false;
    const item = state.intimacoes.find(x => mesmoIdIntimacao(x.id,id));
    if (item) item.status = 'cumprida';
    return true;
  }

  function sessaoAtual() { return JSON.stringify([state.empresaId,state.user?.id]); }

  confirmar.onclick = async () => {
    if (ocupado || !revisao.length) return;
    const sessao = sessaoAtual();
    const lote = revisao;
    if (sessao !== sessaoDaCaixa || lote.some(i => !selecao.has(String(i.id)))) {
      modal.close();
      toast('A lista mudou. Confira novamente a seleção.', 'error');
      return;
    }
    ocupado = confirmar.disabled = cancelar.disabled = true;
    const falhas = [];
    try {
      for (const [pos,i] of lote.entries()) {
        aviso.textContent = 'Conferindo ' + (pos + 1) + ' de ' + lote.length + '…';
        if (sessao !== sessaoAtual()) break;
        try {
          if (!await baixar(i, sessao)) falhas.push(i);
        } catch { falhas.push(i); }
      }
    } finally {
      ocupado = confirmar.disabled = cancelar.disabled = false;
      revisao = [];
      selecao.clear();
    }
    if (sessao !== sessaoAtual()) { modal.close(); return; }
    if (falhas.length) {
      confirmar.hidden = true;
      cancelar.textContent = 'Fechar';
      aviso.textContent = (lote.length - falhas.length) + ' de ' + lote.length +
        ' baixadas. Confira os itens acima antes de tentar novamente. O status mudou ou a baixa não foi confirmada.';
      [...modal.querySelectorAll('li')].forEach((li,pos) => { li.hidden = !falhas.includes(lote[pos]); });
    } else {
      modal.close();
      toast(lote.length === 1 ? 'Intimação cumprida.' : lote.length + ' intimações cumpridas.');
    }
    renderIntimacoesAba();
    renderDashboard();
    if (state.currentPastaId) carregarAndamentosCNJ(state.currentPastaId);
  };
  return {campo, montar};
})();
