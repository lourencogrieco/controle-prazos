// Filtros de apresentação: não modificam lançamentos nem chamam a sincronização.
function intervaloFiltroPrazos(modo, dia, hoje) {
  const valido = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
    Number.isFinite(Date.parse(value + 'T12:00:00Z')) &&
    new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
  if (modo === 'all') return {inicio:null,fim:null};
  if (modo === 'hoje') return {inicio:hoje,fim:hoje};
  if (modo === 'dia') return valido(dia) ? {inicio:dia,fim:dia} : null;
  const base = new Date(hoje + 'T12:00:00Z');
  if (modo === 'anteriores') {
    base.setUTCDate(base.getUTCDate() - 1);
    return {inicio:null, fim:base.toISOString().slice(0,10)};
  }
  if (modo === 'mes' || modo === 'mes-anterior') {
    base.setUTCDate(1);
    if (modo === 'mes-anterior') base.setUTCMonth(base.getUTCMonth()-1);
    const inicio=base.toISOString().slice(0,10);
    base.setUTCMonth(base.getUTCMonth()+1);base.setUTCDate(0);
    return {inicio,fim:base.toISOString().slice(0,10)};
  }
  base.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
  const add = n => {const d=new Date(base);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  return modo === 'proxima' ? {inicio:add(7),fim:add(13)} : {inicio:add(0),fim:add(modo === 'atual' ? 6 : 13)};
}

function dataNoFiltroPrazos(data, intervalo) {
  if (!intervalo) return false;
  if (intervalo.inicio === null && intervalo.fim === null) return true;
  return !!data && (!intervalo.inicio || data >= intervalo.inicio) && data <= intervalo.fim;
}

// Ordem padrão: data interna crescente (comportamento anterior). Por vencimento, usa o prazo final;
// empates mantêm a ordem padrão e os registros sem prazo final ficam no fim, nos dois sentidos.
function ordenarPrazosPorVencimento(registros, ordem = '') {
  const padrao = (a, b) => String(a.due || '').localeCompare(String(b.due || ''));
  const lista = [...registros];
  if (ordem !== 'vencimento-proximo' && ordem !== 'vencimento-distante') return lista.sort(padrao);
  const sentido = ordem === 'vencimento-distante' ? -1 : 1;
  return lista.sort((a, b) => {
    const fa = String(a.final_due || ''), fb = String(b.final_due || '');
    if (!fa !== !fb) return fa ? -1 : 1;
    return (fa ? sentido * fa.localeCompare(fb) : 0) || padrao(a, b);
  });
}

function correspondeResponsavelPrazo(registro, filtro, usuarioId, publicacao=false) {
  if (!filtro) return true;
  const responsavel = filtro === 'meu' ? usuarioId : filtro;
  if (!responsavel) return false;
  if (publicacao) return (registro.lawyers || []).includes(responsavel);
  const ids = registro.responsibleIds || [registro.lawyer].filter(Boolean);
  return responsavel === 'nao-informado' ? !ids.length : ids.includes(responsavel);
}

// Read-only projection: native requests keep their own IDs, storage and history.
// Never infer duplicates from a process/date alone: distinct acts may share both.
function indiceResponsaveisPainel(usuarios = []) {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const names = new Map([
    ['lourenco grieco neto','lourenco'], ['lucca blois','lucca'],
    ['lucca blois rodrigues ventura','lucca'], ['jose jeronimo nogueira de lima','jeronimo']
  ]);
  for (const u of usuarios) {
    const email = String(u.email || '').toLowerCase();
    for (const id of ['lourenco','lucca','jeronimo'])
      if (email === id + '@ngadvogados.com.br') names.set(norm(u.nome), id);
  }
  return (responsavel) => [...new Set(String(responsavel || '').split(/[;,]/).map(n => names.get(norm(n))).filter(Boolean))];
}

// O CNJ identifica a pasta, mas um processo pode ter vários prazos.
function prazosComPastaParaConsulta(prazos, pastas = []) {
  const porId = new Map(pastas.map(p => [p.id, p]));
  const porProcesso = new Map();
  function chave(numero) {
    const valor = String(numero || '').trim();
    return /^(?:\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})$/.test(valor)
      ? valor.replace(/\D/g, '') : '';
  }
  for (const pasta of pastas) {
    const numeros = [pasta.processo, ...(pasta.processosVinculados || []).map(v => v?.numero)];
    for (const numero of numeros) {
      const cnj = chave(numero);
      if (!cnj) continue;
      if (!porProcesso.has(cnj)) porProcesso.set(cnj, pasta);
      else if (porProcesso.get(cnj)?.id !== pasta.id) porProcesso.set(cnj, null);
    }
  }
  return prazos.map(prazo => {
    const pasta = prazo.folder_id ? porId.get(prazo.folder_id) : porProcesso.get(chave(prazo.cnj));
    if (!pasta) return prazo;
    return {...prazo, folder_id: pasta.id, folderNumber: pasta.numero || '',
      folderProcess: pasta.processo || '', opposingParty: pasta.parteContraria || '',
      client: prazo.client?.trim() || pasta.cliente || ''};
  });
}

function prazosSemEspelhoIntegrado(prazos, integrados) {
  const linked = new Set(integrados.flatMap(t => [t.id, t.source_id, t.native_id].filter(Boolean)));
  return prazos.filter(p => !linked.has(p.id) && !linked.has('native:' + p.id));
}

function prazosNativosParaConsulta(prazos = [], usuarios = [], integrados = [], incluirCancelados = false) {
  const idsDe = indiceResponsaveisPainel(usuarios);
  return prazosSemEspelhoIntegrado(prazos, integrados).filter(p => incluirCancelados || p.status !== 'Cancelado').map(p => {
    const responsibleIds = idsDe(p.responsavel);
    return {id:'native:' + p.id, nativeId:p.id, native:true, client:p.cliente, folder_id:p.pastaId, internalDate:p.dataInterna,
      cnj:p.processo || '', title:p.tipoPrazo || 'Prazo', text:p.descricao || '',
      completed_by:p.concluidoPor || '', completed_name:p.concluidoNome || '', completed_at:p.concluidoEm || '',
      due:p.dataInterna || p.prazoFatal || '', final_due:p.prazoFatal || '', phase:['Concluído','Concluída'].includes(p.status) ? 'Concluído' : p.status,
      lawyer:responsibleIds[0] || '', responsibleIds, responsibleLabel:p.responsavel || 'Responsável não informado'};
  });
}
