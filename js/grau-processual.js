// Classificação de metadados estruturados. Não inferir o grau de todo o
// histórico pelo órgão atual da pasta nem por palavras no teor de uma decisão.
function grauDoOrgaoJulgador(orgao) {
  const nome = String(orgao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bsupremo tribunal federal\b/.test(nome)) return 'STF';
  if (/\bsuperior tribunal de justica\b/.test(nome)) return 'STJ';
  if (/\b(?:colegio|turma|turmas) recursa(?:l|is)\b/.test(nome)) return 'G2';
  return null;
}

function classificarGrauProcessual({grau, orgao, tribunal, processo} = {}) {
  const trib = String(tribunal || '').toUpperCase();
  if (/\bSTF\b/.test(trib)) return 'STF';
  if (/\bSTJ\b/.test(trib)) return 'STJ';
  const raw = String(grau || '').toUpperCase();
  const explicito = {G1:'G1', JE:'JE', G2:'G2', TR:'G2', SEGUNDO_GRAU:'G2', STF:'STF', STJ:'STJ', SUP:'STJ'}[raw];
  if (['STF', 'STJ'].includes(explicito)) return explicito;
  // Um número originário permanece igual no Colégio Recursal. O órgão do
  // próprio ato é mais informativo que G1 preenchido por padrão na importação.
  const grauOrgao = grauDoOrgaoJulgador(orgao);
  if (grauOrgao) return grauOrgao;
  if (explicito) return explicito;
  const numero = String(processo || '').replace(/\D/g, '');
  if (numero.length === 20) {
    if (numero[13] === '1') return 'STF';
    if (numero[13] === '3') return 'STJ';
    if (numero.slice(16) === '0000') return 'G2';
  }
  return 'G1';
}
