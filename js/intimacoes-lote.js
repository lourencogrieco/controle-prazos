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

  async function baixar(lote, sessao) {
    const caixa = new Map(caixaDeIntimacoes().map(i => [String(i.id),i]));
    const itens = [];
    for (const i of lote) {
      const id = String(i.id), atual = caixa.get(id);
      if (!pendente(atual) || atual.texto !== i.texto || atual.processo !== i.processo ||
          atual.dataPublicacao !== i.dataPublicacao || atual.pastaId !== i.pastaId ||
          atual.publicacaoVps !== i.publicacaoVps) continue;
      const item = {id,cnj:i.processo || '',data:i.dataPublicacao,texto:i.texto || '',
        recibos:atual.recibosDoAto || [],so_vps:!!atual.soVps};
      if (atual.soVps) Object.assign(item,{tribunal:i.tribunal,tipo:i.tipoComunicacao,
        orgao:i.orgao,documento:i.tipoDocumento,classe:i.nomeClasse,link:i.link});
      itens.push(item);
    }
    if (!itens.length) return lote;
    const {data,error} = await db.rpc('baixar_intimacoes_lote',{p_empresa:state.empresaId,p_itens:itens});
    if (sessao !== sessaoAtual()) return lote;
    if (error || !Array.isArray(data)) throw Error('Lote sem confirmação.');
    const respostas = new Map(data.map(r=>[String(r.recibo),r]));
    if (respostas.size !== itens.length || data.length !== itens.length ||
        itens.some(i=>!respostas.has(i.id))) throw Error('Resposta incompleta.');
    return lote.filter(i=>{
      const r = respostas.get(String(i.id));
      if (!r) return true;
      const sucesso = r.resultado === 'baixada' && r.situacao === 'cumprida';
      const local = state.intimacoes.find(x=>mesmoIdIntimacao(x.id,i.id));
      if (local && r.situacao && local.status === 'pendente') local.status = r.situacao;
      if (!local && sucesso && i.soVps) {
        // A mensagem do Realtime pode chegar depois da confirmação do lote.
        const id = Number.isSafeInteger(Number(i.id)) ? Number(i.id) : i.id;
        state.intimacoes.unshift({...i,id,soVps:false,status:'cumprida',conferirPrazo:false});
      }
      return !sucesso;
    });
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
    confirmar.textContent = 'Processando…';
    aviso.textContent = 'Enviando ' + lote.length + (lote.length === 1 ? ' intimação…' : ' intimações em lote…');
    let falhas = lote, semResposta = false;
    try {
      falhas = await baixar(lote,sessao);
    } catch {
      // Uma perda de conexão não comprova que o lote falhou. Nunca reenviar sozinho.
      semResposta = true;
    } finally {
      ocupado = confirmar.disabled = cancelar.disabled = false;
      revisao = [];
      selecao.clear();
    }
    if (sessao !== sessaoAtual()) { modal.close(); return; }
    if (falhas.length) {
      confirmar.hidden = true;
      cancelar.textContent = 'Fechar';
      aviso.textContent = semResposta
        ? 'O servidor não confirmou o resultado. Confira a lista atualizada antes de tentar novamente.'
        : (lote.length - falhas.length) + ' de ' + lote.length +
        ' baixadas. Confira os itens acima antes de tentar novamente. O status mudou ou a baixa não foi confirmada.';
      if (typeof atualizarIntimacoesEmTempoReal === 'function') atualizarIntimacoesEmTempoReal(state.empresaId);
      [...modal.querySelectorAll('li')].forEach((li,pos) => { li.hidden = !falhas.includes(lote[pos]); });
    } else {
      modal.close();
      toast(lote.length === 1 ? 'Intimação cumprida.' : lote.length + ' intimações cumpridas.');
    }
    renderIntimacoesAba();
    renderDashboard();
    if (state.currentPastaId && document.getElementById('view-pastas')?.classList.contains('is-active'))
      carregarAndamentosCNJ(state.currentPastaId);
  };
  return {campo, montar};
})();
