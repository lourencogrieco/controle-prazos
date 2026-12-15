const ADVOGADOS_INTIMACOES = {
  SP390928:{id:'lourenco',nome:'Lourenço'},
  SP487968:{id:'lucca',nome:'Lucca'},
  SP272305:{id:'jeronimo',nome:'Jerônimo'}
};

function oabsDoAtoOficial(ato) {
  if (!Array.isArray(ato.destinatarioadvogados) || !ato.destinatarioadvogados.some(item =>
    item?.advogado?.numero_oab && item?.advogado?.uf_oab)) return null;
  return [...new Set(ato.destinatarioadvogados.map(item => {
    const a = item?.advogado || {};
    return String(a.uf_oab || '').trim().toUpperCase() + String(a.numero_oab || '').replace(/\D/g,'').replace(/^0+/,'');
  }).filter(oab => Object.hasOwn(ADVOGADOS_INTIMACOES,oab)))];
}

function intimacaoNoEscopo(item, filtro, meuId) {
  if (filtro === 'todos') return true;
  const advogados = (item.oabsDestinatarias || []).map(oab => ADVOGADOS_INTIMACOES[oab]?.id).filter(Boolean);
  return filtro === 'sem_identificacao' ? !advogados.length && !item.destinatariosConferidos : advogados.includes(filtro === 'meu' ? meuId : filtro);
}

function escopoPessoalIntimacoes() {
  const perfil = state.meuPerfil;
  return window.NGPrazos?.fonteIntimacoes?.()?.dados.user.id ||
    indiceResponsaveisPainel(state.usuarios)(perfil?.nome)[0] || '';
}

function recibosDeColeta(dados) {
  const formato = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',
    hour:'2-digit',minute:'2-digit', hour12:false});
  return Object.values(ADVOGADOS_INTIMACOES).map(({id,nome}) => {
    const data = new Date(dados?.meta?.['djen_report_' + id] || '');
    return nome + ' ' + (Number.isFinite(data.getTime()) ? formato.format(data) : 'sem recibo');
  }).join(' · ');
}

function explicarConferenciaPrazo(motivo) {
  if (motivo === 'Também encontrado pela Aia: aguardar/vincular o lançamento dela, sem duplicar.')
    return 'Lourenço está entre os destinatários. Confira se a Aia já lançou este prazo.';
  return motivo || '';
}

// Equivale a destinos_recibos_djen na carga inicial. Não usar _pastaPorProcesso:
// ela devolve uma pasta mesmo quando há mais de uma para o mesmo número.
function indiceInicialDJEN(pastas, andamentos, nativas, arquivadas) {
  const donos = new Map(), ids = new Set(pastas.map(p=>p.id));
  const porId = new Map(nativas.map(i=>[String(i.id),i]));
  function incluir(numero, pasta) {
    const cnj = String(numero || '').replace(/\D/g,'');
    if (cnj.length !== 20 || !ids.has(pasta)) return;
    if (!donos.has(cnj)) donos.set(cnj,pasta);
    else if (donos.get(cnj) !== pasta) donos.set(cnj,null);
  }
  for (const pasta of pastas) {
    incluir(pasta.processo,pasta.id);
    for (const v of pasta.processosVinculados || [])
      if (v?.tipo === 'Incidente' || v?.tipo === 'Recurso') incluir(v.numero,pasta.id);
  }
  for (const a of andamentos) incluir(a.numero_processo,a.pasta_id);
  return publicacoes => {
    const destinos = new Map();
    for (const p of publicacoes) {
      const cnj = String(p.cnj || '').replace(/\D/g,'');
      for (const id of p.recibos || []) {
        const nativa = porId.get(id);
        // Uma linha nativa sem pasta também pode ser um desvínculo manual.
        destinos.set(id, {id,pasta_id:nativa ? nativa.pastaId : donos.get(cnj) || null,
          arquivado:arquivadas.has(id) || nativa?.status === 'arquivada'});
      }
    }
    return destinos;
  };
}

async function lerIdsArquivadosDJEN(empresa) {
  const ids = new Set();
  let ultimo;
  for (;;) {
    let q = db.from('intimacoes_pje_arquivadas_log').select('intimacao_id')
      .eq('empresa_id',empresa).order('intimacao_id').limit(500);
    if (ultimo) q = q.gt('intimacao_id',ultimo);
    const {data,error} = await q;
    if (error || !data) return null;
    for (const r of data) ids.add(r.intimacao_id);
    if (data.length < 500) return ids;
    ultimo = data.at(-1).intimacao_id;
  }
}

// Um grupo do DJEN pode ter recibos para vários advogados. O CNJ identifica
// a pasta, enquanto os IDs oficiais identificam a publicação entre as fontes.
async function consultarDestinosDJEN(empresa, publicacoes) {
  const recibos = publicacoes.flatMap(p => (p.recibos || []).map(id => ({
    id, cnj: String(p.cnj || '').replace(/\D/g, '')
  })));
  const destinos = new Map();
  // Cada chamada cruza toda a base de pastas. Agrupa abaixo do limite da API
  // e recua para lotes pequenos se o servidor limitar ou interromper a consulta.
  async function consultar(lote) {
    const {data, error} = await db.rpc('destinos_recibos_djen', {p_empresa:empresa, p_recibos:lote});
    if (lote.length > 250 && (error?.code === '57014' || (!error && data?.length < lote.length))) {
      for (let i = 0; i < lote.length; i += 250) await consultar(lote.slice(i, i + 250));
      return;
    }
    if (error) throw error;
    if (data?.length !== lote.length) throw new Error('Consulta incompleta dos destinos das publicações.');
    for (const linha of data) destinos.set(linha.id, linha);
    if (lote.some(r => !destinos.has(String(r.id)))) throw new Error('Recibo ausente na consulta.');
  }
  for (let i = 0; i < recibos.length; i += 800) await consultar(recibos.slice(i, i + 800));
  return destinos;
}

function unificarIntimacoes(nativas, fonte, prazosNativos = []) {
  const itens = new Map(nativas.map(i => [String(i.id), i]));
  if (!fonte) return [...itens.values()];
  const decisao = new Map(fonte.dados.deadline_decisions.map(d => [d.publication_id, d]));
  const prazos = new Map(fonte.dados.tasks.filter(t => t.publication_id).map(t => [t.publication_id, t]));
  const idsComPrazo = new Set(prazosNativos.filter(t => t.intimacaoId).map(t => String(t.intimacaoId)));
  for (const p of fonte.dados.publications) {
    const ids = p.recibos || [];
    if (!ids.length) continue;
    const recebidas = ids.map(id => itens.get(id)).filter(Boolean);
    const destinos = ids.map(id => fonte.destinos.get(id));
    if (destinos.some(d => !d)) continue;
    if (destinos.some(d => d.arquivado) || recebidas.some(i => i.status === 'arquivada')) {
      // Mantém somente o registro nativo de arquivo, inclusive após uma reimportação.
      for (const id of ids) if (itens.get(id)?.status !== 'arquivada') itens.delete(id);
      continue;
    }

    const d = decisao.get(p.id);
    const t = prazos.get(p.id);
    const temPrazoNativo = ids.some(id => idsComPrazo.has(id));
    const textoAlterado = d?.reason === 'Teor do ato mudou após o cálculo; conferir prazo existente, sem sobrescrever.';
    const meta = {publicacaoVps:p.id, arquivoPessoal:fonte.arquivadas.has(p.id), prazoNativo:temPrazoNativo,
      canceladaNaOrigem:!p.active, conferirPrazo:!!p.active && d?.status === 'review' && (textoAlterado || (!temPrazoNativo && t?.sync !== 'synced')),
      motivoPrazo:explicarConferenciaPrazo(d?.reason), prazoVinculado:!!t || temPrazoNativo};
    const doc = p.documento || {};
    // Vínculos manuais diferentes em recibos do mesmo ato devem ser respeitados.
    const pastas = new Set(destinos.map(dest => dest.pasta_id));
    for (const pastaId of pastas) {
      const grupo = ids.filter(id => fonte.destinos.get(id).pasta_id === pastaId);
      const original = grupo.map(id => itens.get(id)).find(i => i && i.status !== 'pendente') ||
        grupo.map(id => itens.get(id)).find(Boolean);
      const linha = original || {id:grupo[0], soVps:true, pastaId, processo:p.cnj, dataPublicacao:p.published,
        texto:p.text, tribunal:doc.siglaTribunal, tipoComunicacao:doc.tipoComunicacao, orgao:doc.nomeOrgao,
        link:doc.link, tipoDocumento:doc.tipoDocumento, nomeClasse:doc.nomeClasse, status:'pendente'};
      for (const id of grupo) itens.delete(id);
      const status = linha.status === 'pendente' && (t || temPrazoNativo) ? 'prazo_agendado' : linha.status;
      const oabsDestinatarias = [...new Set([...(p.oabs_destinatarias || []),...(linha.oabsDestinatarias || [])])];
      itens.set(String(linha.id), {...linha,...meta,recibosDoAto:grupo,status,oabsDestinatarias,destinatariosConferidos:linha.destinatariosConferidos || Array.isArray(p.oabs_destinatarias), conferirPrazo:meta.conferirPrazo && linha.status !== 'cumprida'});
    }
  }
  return [...itens.values()].sort((a,b) => String(b.dataPublicacao).localeCompare(String(a.dataPublicacao)));
}

function avisoDaCaixa() {
  if (state.erroCaixaNativa) return 'Não foi possível atualizar as intimações do escritório. A lista pode estar incompleta.';
  return window.NGPrazos?.avisoIntimacoes?.() || '';
}

function caixaDeIntimacoes(nativas = state.intimacoes) {
  const fonte = window.NGPrazos?.fonteIntimacoes?.();
  const linhas = fonte?.diaParcial ? (nativas || []).filter(i => i.dataPublicacao === fonte.diaParcial) : nativas;
  return unificarIntimacoes(linhas || [], fonte, state.prazos || []);
}

// Somente ações explícitas de status, vínculo e tarefa precisam de uma linha
// nativa. Abrir a caixa, ler o texto e consultar a pasta são apenas leituras.
async function prepararRegistroDaIntimacao(i) {
  try {
    const {error} = await db.rpc('garantir_recibo_intimacao', {p_empresa:state.empresaId,
      p_item:{id:String(i.id), data:i.dataPublicacao, cnj:i.processo, texto:i.texto, tribunal:i.tribunal,
        tipo:i.tipoComunicacao, orgao:i.orgao, documento:i.tipoDocumento, classe:i.nomeClasse, link:i.link}});
    if (error) throw error;
    const carga = await db.from('intimacoes_com_pasta').select('*').eq('empresa_id',state.empresaId).eq('id',i.id).single();
    if (carga.error || !carga.data || carga.data.status_lhub === 'arquivada') throw new Error();
    _stateUpsert(state.intimacoes, dbParaIntimacao(carga.data));
    return true;
  } catch {
    toast('Não foi possível confirmar o registro desta publicação. Atualize a lista antes de tentar novamente.', 'error');
    return false;
  }
}
