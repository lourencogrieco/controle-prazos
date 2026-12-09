// A aba lê exclusivamente a pasta aberta pela identidade do escritório e da sessão.
const AtendimentoPasta = (() => {
  const el = id => document.getElementById(id);
  const form = el('atFormulario');
  const tipos = ['Reunião', 'Telefone', 'E-mail', 'Mensagem', 'Outro'];
  const colunas = 'id,cliente,ocorrido_em,assunto,tipo,duracao_minutos';
  const tamanho = 10;
  let contexto = null;
  let consulta = 0;
  let registros = [];
  let pagina = 0;
  let carregado = false;
  let tentativa = null;

  for (const tipo of tipos) {
    form.elements.tipo.add(new Option(tipo, tipo));
    el('atFiltroTipo').add(new Option(tipo, tipo));
  }

  function atual(ctx) {
    return ctx && ctx === contexto && ctx.pastaId === state.currentPastaId &&
      ctx.empresa === state.empresaId && ctx.usuario === state.user?.id;
  }

  function limparFiltros() {
    for (const id of ['atBusca', 'atFiltroTipo', 'atDe', 'atAte']) el(id).value = '';
    pagina = 0;
  }

  function limpar() {
    contexto = null;
    tentativa = null;
    registros = [];
    carregado = false;
    limparFiltros();
    form.reset();
    form.querySelector('fieldset').disabled = false;
    el('atMensagem').textContent = '';
    el('atLinhas').replaceChildren();
    el('atClientes').replaceChildren();
    el('atTotal').textContent = '';
    for (const id of ['atCadastro', 'atFiltros', 'atNovo', 'atRecarregar']) el(id).hidden = true;
    el('atFiltrar').setAttribute('aria-expanded', 'false');
    el('atExportar').disabled = true;
  }

  async function abrir() {
    const pasta = state.pastas.find(p => p.id === state.currentPastaId);
    if (!pasta || !state.empresaId || !state.user?.id) { limpar(); return; }
    if (!atual(contexto)) {
      limpar();
      contexto = {pastaId: pasta.id, empresa: state.empresaId, usuario: state.user.id, numero: pasta.numero};
    }
    el('atNovo').hidden = !podeEditarRegistro();
    await carregar(contexto);
  }

  async function carregar(ctx) {
    const versao = ++consulta;
    carregado = false;
    el('atExportar').disabled = true;
    el('atRecarregar').hidden = true;
    el('atMensagem').textContent = 'Carregando atendimentos…';
    try {
      const {data, error} = await lerPaginasPorId(() => db.from('atendimentos_pasta').select(colunas)
        .eq('empresa_id', ctx.empresa).eq('pasta_id', ctx.pastaId), 'ocorrido_em', true);
      if (!atual(ctx) || versao !== consulta) return;
      if (error) throw error;
      registros = data;
      carregado = true;
      el('atMensagem').textContent = '';
      render();
    } catch {
      if (!atual(ctx) || versao !== consulta) return;
      el('atMensagem').textContent = 'Não foi possível atualizar os atendimentos desta pasta.';
      el('atRecarregar').hidden = false;
    }
  }

  const normalizar = texto => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const dataHora = texto => texto.slice(0, 10).split('-').reverse().join('/') + ' ' + texto.slice(11, 16);

  function filtrados() {
    const busca = normalizar(el('atBusca').value);
    const tipo = el('atFiltroTipo').value;
    const de = el('atDe').value;
    const ate = el('atAte').value;
    return registros.filter(r => {
      const dia = r.ocorrido_em.slice(0, 10);
      return (!tipo || r.tipo === tipo) && (!de || dia >= de) && (!ate || dia <= ate) &&
        (!busca || normalizar(r.cliente + ' ' + r.assunto).includes(busca));
    });
  }

  function render() {
    if (!atual(contexto)) return;
    const intervaloInvalido = el('atAte').value && el('atDe').value > el('atAte').value;
    const lista = filtrados();
    pagina = Math.min(pagina, Math.max(0, Math.ceil(lista.length / tamanho) - 1));
    const inicio = pagina * tamanho;
    el('atLinhas').innerHTML = lista.slice(inicio, inicio + tamanho).map(r =>
      '<tr>' + [dataHora(r.ocorrido_em), r.cliente, r.assunto, r.tipo,
        r.duracao_minutos == null ? '—' : r.duracao_minutos + ' min'].map(v => '<td>' + escHtml(v) + '</td>').join('') + '</tr>'
    ).join('');
    if (carregado && !lista.length) {
      const mensagem = intervaloInvalido ? 'A data final deve ser igual ou posterior à inicial.'
        : registros.length ? 'Nenhum atendimento corresponde aos filtros.' : 'Nenhum atendimento cadastrado nesta pasta.';
      el('atLinhas').innerHTML = '<tr><td colspan="5" class="tbl-empty">' + mensagem + '</td></tr>';
    }
    el('atTotal').textContent = lista.length ? (inicio + 1) + '–' + Math.min(inicio + tamanho, lista.length) + ' de ' + lista.length : '';
    el('atAnterior').disabled = pagina === 0;
    el('atProxima').disabled = inicio + tamanho >= lista.length;
    el('atExportar').disabled = !carregado || !lista.length;
  }

  el('atFiltrar').onclick = () => {
    const painel = el('atFiltros');
    painel.hidden = !painel.hidden;
    el('atFiltrar').setAttribute('aria-expanded', String(!painel.hidden));
  };
  for (const id of ['atBusca', 'atDe', 'atAte', 'atFiltroTipo']) {
    el(id).addEventListener(id === 'atBusca' ? 'input' : 'change', () => { pagina = 0; render(); });
  }
  el('atLimpar').onclick = () => { limparFiltros(); render(); };
  el('atAnterior').onclick = () => { if (pagina > 0) pagina--; render(); };
  el('atProxima').onclick = () => { pagina++; render(); };
  el('atRecarregar').onclick = abrir;
  el('atExportar').onclick = () => {
    if (!atual(contexto) || !carregado) return;
    const dados = filtrados().map(r => ({...r, pasta: contexto.numero, data: dataHora(r.ocorrido_em)}));
    exportarCSV(dados, [
      {key:'pasta',label:'Pasta'}, {key:'data',label:'Data e hora (Brasília)'}, {key:'cliente',label:'Cliente'},
      {key:'assunto',label:'Assunto'}, {key:'tipo',label:'Tipo'}, {key:'duracao_minutos',label:'Duração (min)'}
    ], 'Atendimentos-' + contexto.numero.replace(/[^\w.-]/g, '-') + '.csv');
  };

  el('atNovo').onclick = () => {
    if (!atual(contexto) || !podeEditarRegistro() || !el('atCadastro').hidden) return;
    const pasta = state.pastas.find(p => p.id === contexto.pastaId);
    if (!pasta) return;
    form.reset();
    tentativa = {id: crypto.randomUUID(), ctx: contexto};
    const clientes = separarNomesClientes(pasta.cliente);
    el('atClientes').replaceChildren(...clientes.map(nome => new Option(nome, nome)));
    form.elements.cliente.value = clientes.length === 1 ? clientes[0] : '';
    const partes = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit',
      day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(new Date());
    const data = Object.fromEntries(partes.map(p => [p.type, p.value]));
    form.elements.ocorrido_em.value = data.year + '-' + data.month + '-' + data.day + 'T' + data.hour + ':' + data.minute;
    el('atCadastro').hidden = false;
    form.elements.assunto.focus();
  };
  el('atCancelar').onclick = () => { tentativa = null; form.reset(); el('atCadastro').hidden = true; };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const envio = tentativa;
    const campos = form.querySelector('fieldset');
    if (!envio || !atual(envio.ctx) || !podeEditarRegistro() || campos.disabled || !form.reportValidity()) return;
    const dados = Object.fromEntries(new FormData(form));
    dados.assunto = dados.assunto.trim();
    dados.cliente = dados.cliente.trim();
    if (!dados.assunto || !dados.cliente) { toast('Preencha o cliente e o assunto.', 'error'); return; }
    dados.duracao_minutos = dados.duracao_minutos ? Number(dados.duracao_minutos) : null;
    campos.disabled = true;
    try {
      const {error} = await db.from('atendimentos_pasta').insert({...dados, id: envio.id,
        empresa_id: envio.ctx.empresa, pasta_id: envio.ctx.pastaId});
      if (!atual(envio.ctx) || tentativa !== envio) return;
      if (error?.code === '23505') {
        const {data: salvo, error: leitura} = await db.from('atendimentos_pasta').select(colunas)
          .eq('id', envio.id).eq('empresa_id', envio.ctx.empresa).eq('pasta_id', envio.ctx.pastaId).maybeSingle();
        if (!atual(envio.ctx) || tentativa !== envio) return;
        if (leitura || !salvo) throw error;
        if (salvo.ocorrido_em.slice(0,16) !== dados.ocorrido_em ||
            ['assunto','cliente','tipo','duracao_minutos'].some(k => salvo[k] !== dados[k])) {
          toast('O envio anterior já foi salvo com outros dados. Confira o registro na lista.', 'error');
          await carregar(envio.ctx);
          return;
        }
      } else if (error) throw error;
      tentativa = null;
      campos.disabled = false;
      el('atCadastro').hidden = true;
      form.reset();
      pagina = 0;
      toast('Atendimento salvo na pasta.');
      await carregar(envio.ctx);
    } catch {
      if (atual(envio.ctx) && tentativa === envio)
        toast('Não foi possível confirmar o cadastro. Tente salvar novamente.', 'error');
    } finally {
      if (tentativa === envio) campos.disabled = false;
    }
  });
  return {abrir, limpar};
})();
