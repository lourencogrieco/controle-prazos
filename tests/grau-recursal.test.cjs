const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const state = {empresaId:'office',currentPastaId:'case',pastas:[{id:'case',processo:'1234567-00.2026.8.26.0001'}],intimacoes:[]};
  const ctx = {state, document:{getElementById:()=>null}, Date};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('js/grau-processual.js','utf8'),ctx);
  const source = fs.readFileSync('js/intimacoes.js','utf8');
  vm.runInContext(source.slice(source.indexOf('function grauProcessoIntimacao('),source.indexOf('function isGrauRecursal(')),ctx);
  const andamentos = fs.readFileSync('js/andamentos.js','utf8');
  vm.runInContext(andamentos.slice(0,andamentos.indexOf('function renderAndamentosNasInstancias(')),ctx);
  return ctx;
}

test('Colégio e Turmas Recursais usam G2 mesmo conservando o CNJ de origem',()=>{
  const c = setup();
  for (const orgao of ['UPJ do Colégio Recursal dos Juizados Especiais', '1ª Turma Recursal', 'Turmas Recursais']) {
    for (const grau of [null,'G1']) assert.equal(c.grauProcessoIntimacao({orgao,grau,processo:c.state.pastas[0].processo}),'G2');
  }
  assert.equal(c.grauProcessoIntimacao({orgao:'Juizado Especial Cível',processo:c.state.pastas[0].processo}),'G1');
  assert.equal(c.grauProcessoIntimacao({orgao:'1ª Vara',texto:'Remessa ao Colégio Recursal',processo:c.state.pastas[0].processo}),'G1');
  assert.equal(c.grauProcessoIntimacao({grau:'TR'}),'G2');
  assert.equal(c.grauProcessoIntimacao({grau:'G2',orgao:'Órgão não informado'}),'G2');
  assert.equal(c.grauProcessoIntimacao({tribunal:'STJ'}),'STJ');
});

test('ato recursal vinculado não move os movimentos G1 nem escreve ou duplica registros',()=>{
  const c = setup();
  const base = [{id:'origin',grau:'G1',numero_processo:c.state.pastas[0].processo,nome:'Sentença',data_hora:'2026-01-01T12:00:00Z'},
    {id:'manual',grau:'G1',numero_processo:c.state.pastas[0].processo,nome:'Registro manual',tribunal:'manual',data_hora:'2026-01-02T12:00:00Z'}];
  c.state.intimacoes = [{id:'notice',pastaId:'case',grau:null,orgao:'Colégio Recursal',processo:c.state.pastas[0].processo,dataPublicacao:'2026-02-01',texto:''}];
  const before = JSON.stringify(base);
  for(let i=0;i<2;i++) {
    const result=c.montarAndamentosComIntimacoesVinculadas(base,'case');
    assert.equal(result.length,3);
    assert.equal(result.find(a=>a.id==='intimacao-notice').grau,'G2');
    assert.equal(result.filter(a=>a.grau==='G1').length,2);
    assert.equal(new Set(result.map(a=>a.id)).size,3);
  }
  assert.equal(JSON.stringify(base),before);
  assert.equal(c.state.intimacoes[0].grau,null);
});
