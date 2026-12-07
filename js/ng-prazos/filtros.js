// Filtros de apresentação: não modificam lançamentos nem chamam a sincronização.
function intervaloFiltroPrazos(modo, dia, hoje) {
  const valido = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
    Number.isFinite(Date.parse(value + 'T12:00:00Z')) &&
    new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
  if (modo === 'all') return {inicio:null,fim:null};
  if (modo === 'hoje') return {inicio:hoje,fim:hoje};
  if (modo === 'dia') return valido(dia) ? {inicio:dia,fim:dia} : null;
  const base = new Date(hoje + 'T12:00:00Z');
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
  return intervalo.inicio === null || (data >= intervalo.inicio && data <= intervalo.fim);
}

function correspondeResponsavelPrazo(registro, filtro, usuarioId, publicacao=false) {
  if (!filtro) return true;
  const responsavel = filtro === 'meu' ? usuarioId : filtro;
  if (!responsavel) return false;
  if (publicacao) return (registro.lawyers || []).includes(responsavel);
  return responsavel === 'nao-informado' ? !registro.lawyer : registro.lawyer === responsavel;
}
