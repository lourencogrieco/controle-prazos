// Projeção de leitura do mesmo conjunto de prazos vinculado à pasta.
const SolicitacoesPasta = (() => {
  const el = id => document.getElementById(id);
  const busca = el('solBusca'), responsavel = el('solResponsavel'), situacao = el('solSituacao');
  const de = el('solDe'), ate = el('solAte');
  const colunas = [
    {corpo:'ptabSolPendentes', contador:'ptabSolCountPend', fases:['Pendente', 'Atrasado']},
    {corpo:'ptabSolAndamento', contador:'ptabSolCountAnd', fases:['Em andamento', 'Em elaboração', 'Aguardando protocolo', 'Baixa em conferência']},
    {corpo:'ptabSolConcluido', contador:'ptabSolCountConc', fases:['Concluído']}
  ];
  for (const {fases} of colunas) {
    for (const fase of fases) situacao.add(new Option(fase, fase));
  }
  let contexto, registros = [];
  const normalizar = normalizarResponsavelTarefa;

  function limparFiltros() {
    for (const campo of [busca, responsavel, situacao, de, ate]) campo.value = '';
  }

  function mostrarFiltros(aberto) {
    el('solFiltros').hidden = !aberto;
    el('solFiltrar').setAttribute('aria-expanded', String(aberto));
  }

  function atualizar() {
    const pasta = state.pastas.find(p => p.id === state.currentPastaId);
    const atual = JSON.stringify([state.empresaId, state.user?.id, pasta?.id]);
    if (contexto !== atual) {
      limparFiltros();
      mostrarFiltros(false);
      contexto = atual;
    }
    const pessoas = new Map();
    const idsDe = indiceResponsaveisPainel(state.usuarios);
    const selecionado = responsavel.value;
    const nomeAnterior = responsavel.selectedOptions[0]?.textContent;
    registros = [];
    if (pasta && state.empresaId && state.user?.id) {
      const {nativos, integrados, advogados} = prazosDaPasta(pasta.id);
      const porNome = new Map(Object.entries(advogados).map(([id,nome]) => [normalizar(nome), id]));
      const chave = nome => idsDe(nome)[0] || porNome.get(normalizar(nome)) || normalizar(nome);
      const nomesEquipe = new Map((state.usuarios || []).map(u => [chave(u.nome), u.nome]));
      function incluir(p, nomes) {
        if (!colunas.some(c => c.fases.includes(p.status))) return;
        const ids = [...new Set(nomes.map(chave))];
        nomes.forEach(nome => pessoas.set(chave(nome), nomesEquipe.get(chave(nome)) || nome));
        const texto = [p.tipoPrazo, p.cliente, p.processo, p.descricao, p.observacoes, ...nomes].join(' ');
        registros.push({...p, ids, responsavel:nomes.join(';'), texto:normalizar(texto)});
      }
      for (const p of nativos) incluir(p, responsaveisDaTarefa(p));
      for (const t of integrados) {
        let nomes = responsaveisDaTarefa({responsavel:t.responsibleLabel});
        if (!nomes.length) nomes = (t.responsibleIds?.length ? t.responsibleIds : [t.lawyer])
          .filter(Boolean).map(id => advogados[id] || id);
        incluir({id:t.id, tipoPrazo:t.title, cliente:t.client, processo:t.cnj, prazoFatal:t.final_due,
          descricao:t.text, observacoes:t.observations, status:t.phase}, nomes);
      }
    }
    // Se a última solicitação de alguém saiu da pasta, mantenha a seleção e mostre zero.
    if (selecionado && !pessoas.has(selecionado)) pessoas.set(selecionado, nomeAnterior);
    responsavel.replaceChildren(new Option('Todos os responsáveis', ''));
    for (const [id, nome] of [...pessoas].sort((a,b) => a[1].localeCompare(b[1], 'pt-BR'))) {
      responsavel.add(new Option(nome, id));
    }
    responsavel.value = selecionado;
    filtrar();
  }

  function cartao(p) {
    const diff = p.prazoFatal ? daysUntil(p.prazoFatal) : Infinity;
    const dias = diff < 0 ? 'vencido' : diff <= 3 ? 'urgente' : diff <= 10 ? 'aviso' : 'ok';
    return `<article class="req-card${diff <= 3 ? ' req-card--urgent' : ''}" data-id="${escAttr(p.id)}">
      <div class="req-row-top"><div class="req-tags-inline">
        <span class="tag tag--area">Prazo</span><span class="tag tag--type">${escHtml(p.tipoPrazo)}</span>
      </div><button type="button" class="btn-link-sm" data-abrir-prazo>Abrir prazo</button></div>
      <div class="req-row-main"><span class="req-client">${escHtml(p.cliente)}</span></div>
      <div class="req-row-foot"><span class="req-days req-days--${dias}">${p.prazoFatal ? formatDate(p.prazoFatal) : '—'}</span>
        <div class="req-foot-right">${avatarGroup(p.responsavel)}</div></div>
    </article>`;
  }

  function filtrar() {
    const termo = normalizar(busca.value);
    const invalido = de.value && ate.value && de.value > ate.value;
    el('solErroPeriodo').hidden = !invalido;
    const extras = [situacao, de, ate].filter(campo => campo.value).length;
    el('solFiltrar').textContent = extras ? `Filtros (${extras}) ▾` : 'Filtros ▾';
    const resultado = registros.filter(p => !invalido && p.texto.includes(termo) &&
      (!responsavel.value || p.ids.includes(responsavel.value)) &&
      (!situacao.value || p.status === situacao.value) &&
      (!de.value || p.prazoFatal >= de.value) && (!ate.value || (p.prazoFatal && p.prazoFatal <= ate.value)));
    for (const {corpo, contador, fases} of colunas) {
      const itens = resultado.filter(p => fases.includes(p.status));
      el(contador).textContent = itens.length;
      el(corpo).innerHTML = itens.length ? itens.map(cartao).join('') : '<div class="empty-state">Nenhuma solicitação.</div>';
    }
  }

  busca.addEventListener('input', filtrar);
  for (const campo of [responsavel, situacao, de, ate]) campo.addEventListener('change', filtrar);
  el('solFiltrar').addEventListener('click', () => mostrarFiltros(el('solFiltros').hidden));
  el('solLimpar').addEventListener('click', () => { limparFiltros(); filtrar(); });
  el('ptab-solicitacoes').addEventListener('click', evento => {
    const botao = evento.target.closest('[data-abrir-prazo]');
    if (botao) navegarParaPrazo(botao.closest('[data-id]').dataset.id);
  });
  return {atualizar};
})();
