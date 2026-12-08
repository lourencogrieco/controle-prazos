// Completion credit is distinct from current ownership. Never infer an author
// from the assignees: one authenticated completion yields one credit.
const NOMES_ADVOGADOS_PROD = {
  lourenco: 'Lourenço Grieco Neto',
  lucca: 'Lucca Blois',
  jeronimo: 'José Jerônimo Nogueira de Lima',
};
function normalizarNomeProdutividade(v) {
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
}
function idAdvogadoProdutividade(u) {
  const email = String(u?.email || '').toLowerCase();
  return Object.keys(NOMES_ADVOGADOS_PROD).find(id => email === id+'@ngadvogados.com.br'
    || normalizarNomeProdutividade(u?.nome) === normalizarNomeProdutividade(NOMES_ADVOGADOS_PROD[id])) || '';
}
function autoriaConclusao(r, usuarios = []) {
  let id = r.completed_by || r.concluidoPor || '';
  const nomeRegistrado = r.completed_name || r.concluidoNome || '';
  const data = r.completed_at || r.concluidoEm || '';
  if (!id) return {id:'sem-autoria',nome:'Autoria não identificada',data};
  const authId = id.replace(/^lhub:/,'');
  const usuario = usuarios.find(u => u.user_id === authId || idAdvogadoProdutividade(u) === id);
  id = idAdvogadoProdutividade(usuario) || id;
  return {id,nome:usuario?.nome || NOMES_ADVOGADOS_PROD[id] || nomeRegistrado || 'Usuário identificado no histórico',data};
}
function nomeResponsavelProdutividade(nome, usuarios = []) {
  const key = normalizarNomeProdutividade(nome);
  const id = Object.keys(NOMES_ADVOGADOS_PROD).find(id => key === id || key === normalizarNomeProdutividade(NOMES_ADVOGADOS_PROD[id]));
  return (id && autoriaConclusao({completed_by:id},usuarios).nome) || String(nome || '').trim();
}
function diaConclusaoProdutividade(r) {
  const v=r.completed_at || r.concluidoEm;
  if (!v || Number.isNaN(Date.parse(v))) return '';
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
}
