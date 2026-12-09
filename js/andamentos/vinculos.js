// Os vínculos já fazem parte do cadastro da pasta. Só esta coluna é gravada.
(() => {
  const modal = document.getElementById('modalVinculoProcesso');
  const form = document.getElementById('formVinculoProcesso');
  const erro = document.getElementById('erroVinculoProcesso');
  const salvar = form.querySelector('[type=submit]');
  let contexto;

  function abrir(botao) {
    if (!podeEditarRegistro()) return toast('Seu perfil permite apenas consultar esta pasta.', 'error');
    const pasta = state.pastas.find(p => p.id === state.currentPastaId);
    if (!pasta || !state.empresaId || !state.user) return;
    const grau = botao.dataset.vinculoGrau;
    const instancia = botao.id === 'btnNovaInstancia';
    contexto = {pasta:pasta.id, empresa:state.empresaId, usuario:state.user.id, grau, botao, instancia};
    form.reset();
    document.getElementById('tituloVinculoProcesso').textContent = instancia ? 'Nova instância' : 'Novo incidente/recurso';
    salvar.textContent = instancia ? 'Salvar instância' : 'Salvar vínculo';
    for (const [grupo, oculto] of [['camposInstancia', !instancia], ['camposIncidenteRecurso', instancia]]) {
      const campos = document.getElementById(grupo);
      campos.hidden = oculto;
      for (const campo of campos.querySelectorAll('input,select')) campo.disabled = oculto;
    }
    form.elements.tipo.value = grau === 'G1' ? 'Incidente' : 'Recurso';
    document.getElementById('contextoVinculoProcesso').textContent =
      [pasta.numero, pasta.cliente, botao.closest('.instancia-head')?.querySelector('strong')?.textContent].filter(Boolean).join(' · ');
    erro.hidden = true;
    salvar.disabled = false;
    modal.classList.add('open');
    (instancia ? form.elements.grau : form.elements.classe).focus();
  }

  function fechar() {
    if (salvar.disabled) return;
    modal.classList.remove('open');
    contexto?.botao.focus();
    contexto = null;
  }

  document.querySelectorAll('#btnNovaInstancia, [data-vinculo-grau]').forEach(b => b.addEventListener('click', () => abrir(b)));
  modal.querySelectorAll('[data-fechar-vinculo]').forEach(b => b.addEventListener('click', fechar));
  modal.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
  modal.addEventListener('click', e => { if (e.target === modal) fechar(); });

  function vigente(c) {
    return c && contexto === c && c.pasta === state.currentPastaId && c.empresa === state.empresaId &&
      c.usuario === state.user?.id && podeEditarRegistro();
  }

  async function registrar(c, novo) {
    const daPasta = consulta => consulta.eq('empresa_id', c.empresa).eq('id', c.pasta);
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const {data, error} = await daPasta(db.from('pastas').select('processos_vinculados')).single();
      if (error || !data) throw Error(error?.message || 'Pasta indisponível.');
      if (!vigente(c)) throw Error('A pasta ou a sessão mudou. Reabra o cadastro.');
      const atuais = data.processos_vinculados;
      if (c.instancia) {
        const anterior = atuais.find(v => v?.tipo === 'Instância' && v.grau === novo.grau);
        if (anterior) {
          if (novo.orgao && normalizarResponsavelTarefa(anterior.orgao) !== normalizarResponsavelTarefa(novo.orgao))
            throw Error('Esta instância já está cadastrada na pasta. Confira o órgão julgador na seção correspondente.');
          return {vinculos:atuais, criado:false};
        }
      }
      const existe = !c.instancia && atuais.some(v => grauDoVinculo(v) === c.grau && v.tipo === novo.tipo &&
        normalizarNumeroProcesso(v.numero) === normalizarNumeroProcesso(novo.numero) &&
        normalizarResponsavelTarefa(v.classe) === normalizarResponsavelTarefa(novo.classe));
      if (existe) return {vinculos:atuais, criado:false};
      // Comparação no próprio UPDATE evita apagar um vínculo incluído em outra sessão.
      const resultado = await daPasta(db.from('pastas').update({processos_vinculados:[...atuais, novo]}))
        .eq('processos_vinculados', JSON.stringify(atuais)).select('processos_vinculados').maybeSingle();
      if (resultado.error) throw Error(resultado.error.message);
      if (resultado.data) return {vinculos:resultado.data.processos_vinculados, criado:true};
    }
    throw Error('A pasta foi atualizada em outra sessão. Tente salvar novamente.');
  }

  function dadosInstancia() {
    const grau = form.elements.grau.value;
    if (!['G1','G2','STJ','STF'].includes(grau)) throw Error('Selecione o grau da instância.');
    return {tipo:'Instância', grau, orgao:form.elements.orgao.value.trim()};
  }

  function dadosProcesso(grau) {
    const classe = form.elements.classe.value.trim();
    const raw = form.elements.numero.value.trim();
    if (!classe) throw Error('Informe a classe ou descrição.');
    if (!/^(?:\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})$/.test(raw)) throw Error('Informe os 20 dígitos do número CNJ.');
    const numero = normalizarNumeroProcesso(raw).replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6');
    return {tipo:form.elements.tipo.value, grau, classe, numero};
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (salvar.disabled) return;
    const c = contexto;
    salvar.disabled = true;
    erro.hidden = true;
    try {
      if (!vigente(c)) throw Error('A pasta ou a sessão mudou. Reabra o cadastro.');
      const novo = c.instancia ? dadosInstancia() : dadosProcesso(c.grau);
      const resultado = await registrar(c, novo);
      if (!vigente(c)) return;
      const pasta = state.pastas.find(p => p.id === c.pasta);
      if (!pasta) throw Error('Pasta indisponível.');
      pasta.processosVinculados = resultado.vinculos;
      if (c.instancia) mostrarCadastroInstancias(pasta);
      else renderAndamentosNasInstancias(state.andamentosCNJ.filter(a => a.pasta_id === c.pasta));
      salvar.disabled = false;
      fechar();
      if (c.instancia) toast(resultado.criado ? 'Instância cadastrada.' : 'Esta instância já está cadastrada.');
      else toast(resultado.criado ? 'Vínculo cadastrado.' : 'Este vínculo já está cadastrado.');
    } catch (falha) {
      erro.textContent = falha.message || 'Não foi possível confirmar o cadastro.';
      erro.hidden = false;
    } finally { salvar.disabled = false; }
  });
})();
