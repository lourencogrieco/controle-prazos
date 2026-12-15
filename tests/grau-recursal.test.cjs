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

test('árvores separam origem e recurso do mesmo CNJ e permitem expandir o recurso',()=>{
  const c = setup(), elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id,{innerHTML:'',textContent:'',style:{},attributes:{},querySelector:()=>null,setAttribute(k,v){this.attributes[k]=v;}});
    return elements.get(id);
  };
  c.document = {getElementById:el};
  c.escAndamento = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  c._renderInstanciaSuperior = ()=>{};
  const source = fs.readFileSync('js/andamentos.js','utf8');
  vm.runInContext(source.slice(source.indexOf('function renderAndamentosNasInstancias('),source.indexOf('function _renderInstanciaSuperior(')),c);
  c.state.pastas[0].comarca = 'UPJ do Colégio Recursal';
  c.state.intimacoes = [{id:'notice',pastaId:'case',orgao:'UPJ do Colégio Recursal',processo:c.state.pastas[0].processo,dataPublicacao:'2026-02-01',tipoDocumento:'Intimação recursal'}];
  const origin = [{id:'origin',grau:'G1',numero_processo:c.state.pastas[0].processo,nome:'Sentença de origem'}];
  c.renderAndamentosNasInstancias(c.montarAndamentosComIntimacoesVinculadas(origin,'case'));
  assert.match(el('andamentosBody1').innerHTML,/Sentença de origem/);
  assert.doesNotMatch(el('andamentosBody1').innerHTML,/Intimação recursal/);
  const tree=el('instancia2Body').innerHTML;
  assert.match(tree,/Intimação recursal/);
  assert.doesNotMatch(tree,/Sentença de origem/);
  assert.match(tree,/Órgão julgador: UPJ do Colégio Recursal/);
  assert.match(tree,/aria-controls="recursal-card-0"/);
  assert.match(tree,/1234567-00.2026.8.26.0001/);
  assert.doesNotMatch(el('instanciaComarca1').textContent,/Colégio Recursal/);
  el('recursal-card-0').style.display='none';
  c.toggleRecursalCard('recursal-card-0');
  assert.equal(el('recursal-card-0').style.display,'');
  assert.equal(el('recursal-card-0-toggle').attributes['aria-expanded'],'true');
  c.toggleRecursalCard('recursal-card-0');
  assert.equal(el('recursal-card-0').style.display,'none');

  // Órgão conhecido com consulta vazia ainda identifica o recurso, sem copiar G1.
  c.renderAndamentosNasInstancias(origin);
  assert.match(el('instancia2Body').innerHTML,/Nenhum andamento recursal disponível/);
  assert.doesNotMatch(el('instancia2Body').innerHTML,/Sentença de origem/);
  // Trocar para uma pasta de origem remove os dados recursais da pasta anterior.
  c.state.pastas[0].comarca='Comarca de exemplo';
  c.renderAndamentosNasInstancias(origin);
  assert.doesNotMatch(el('instancia2Body').innerHTML,/Colégio Recursal/);
  assert.equal(el('instanciaComarca1').textContent,'Comarca: Comarca de exemplo');
});

test('vínculos cadastrais aparecem sem inventar atos nem repetir recursos com andamento',()=>{
  const c=setup(), els=new Map();
  const el=id=>{
    if (!els.has(id)) els.set(id,{innerHTML:'',style:{},querySelector:()=>null});
    return els.get(id);
  };
  c.document={getElementById:el};
  c.escAndamento=String;
  c._renderInstanciaSuperior=()=>{};
  const src=fs.readFileSync('js/andamentos.js','utf8');
  vm.runInContext(src.slice(src.indexOf('function renderAndamentosNasInstancias('),src.indexOf('function _renderInstanciaSuperior(')),c);
  const p=c.state.pastas[0];
  p.processosVinculados=[
    {tipo:'Recurso',numero:p.processo,classe:'Recurso inominado'},
    {tipo:'Incidente',numero:'1111111-11.2026.8.26.0001',classe:'Cumprimento de sentença'}
  ];
  const movimentos=[
    {id:'principal',grau:'G1',numero_processo:p.processo,nome:'Sentença principal'},
    {id:'recurso',grau:'G2',numero_processo:p.processo,nome:'Julgamento do recurso'},
    {id:'incidente',grau:'G1',numero_processo:p.processosVinculados[1].numero,nome:'Ato do incidente'}
  ];
  c.renderAndamentosNasInstancias(movimentos);
  assert.match(el('andamentosBody1').innerHTML,/Sentença principal/);
  assert.doesNotMatch(el('andamentosBody1').innerHTML,/Ato do incidente/);
  assert.match(el('incidentesDaPasta').innerHTML,/Ato do incidente/);
  assert.equal((el('instancia2Body').innerHTML.match(/id="recursal-card-\d+-toggle"/g)||[]).length,1);
  // A primeira intimação pode chegar antes de existir qualquer movimento no incidente.
  const mapper = fs.readFileSync('js/mappers.js','utf8');
  vm.runInContext(mapper.slice(mapper.indexOf('function dbParaIntimacao('),mapper.indexOf('function dbParaArea(')),c);
  c.state.intimacoes = [c.dbParaIntimacao({id:91,pasta_id_efetiva:p.id,
    numero_processo:p.processosVinculados[1].numero.replace(/\D/g,''),
    tipo_documento:'Intimação do cumprimento',texto:'Referência ao processo principal '+p.processo})];
  for (let leitura=0; leitura<2; leitura++) {
    c.renderAndamentosNasInstancias(c.montarAndamentosComIntimacoesVinculadas(movimentos.slice(0,2),p.id));
    assert.equal((el('incidentesDaPasta').innerHTML.match(/intimacao-91/g)||[]).length,1);
    assert.doesNotMatch(el('andamentosBody1').innerHTML,/intimacao-91/);
    assert.doesNotMatch(el('instancia2Body').innerHTML,/intimacao-91/);
    assert.match(el('andamentosBody1').innerHTML,/Sentença principal/);
  }
  c.renderAndamentosNasInstancias([]);
  assert.match(el('instancia2Body').innerHTML,/Recurso inominado/);
  assert.match(el('incidentesDaPasta').innerHTML,/Cumprimento de sentença/);
  p.processosVinculados=[];
  c.renderAndamentosNasInstancias([]);
  assert.equal(el('incidentesDaPasta').hidden,true);
  assert.equal(el('incidentesDaPasta').innerHTML,'');
});

test('eproc mantém eventos simultâneos em ordem e separa as datas de cada fonte da origem',()=>{
  const c=setup(), elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id,{innerHTML:'',textContent:'',style:{},attributes:{},querySelector:()=>null,setAttribute(k,v){this.attributes[k]=v;}});
    return elements.get(id);
  };
  c.document={getElementById:el}; c.escAndamento=String; c._renderInstanciaSuperior=()=>{};
  const s=fs.readFileSync('js/andamentos.js','utf8');
  vm.runInContext(s.slice(s.indexOf('function renderAndamentosNasInstancias('),s.indexOf('function _renderInstanciaSuperior(')),c);
  const x={numero_processo:c.state.pastas[0].processo,grau:'G1',tribunal:'eproc_tjsp',data_hora:'2026-10-11T01:00:00Z'};
  const rows=[{...x,id:'a',nome:'Embargos',complemento:'eproc · Evento 12'},
    {...x,id:'b',nome:'Conclusos',complemento:'eproc · Evento 13'},
    {...x,id:'c',nome:'Distribuição',tribunal:'api_publica_tjsp',data_hora:'2026-02-03T12:00:00Z'},
    {...x,id:'d',nome:'Embargos',tribunal:'api_publica_tjsp'},
    {...x,id:'e',nome:'Remessa',grau:'G2',tribunal:'api_publica_tjsp',data_hora:'2026-11-01T12:00:00Z'}];
  const result=c.montarAndamentosComIntimacoesVinculadas(rows,'case');
  assert.equal(result.map(a=>a.id).join(','),'e,b,a,c');
  c.renderAndamentosNasInstancias(result);
  const painel=el('fontesAndamentosG1');
  assert.match(painel.textContent,/eproc · 10\/10\/2026.*DataJud · 03\/02\/2026.*mais recentes/);
  assert.equal(rows.length,5);
  c.renderAndamentosNasInstancias([]);
  assert.equal(painel.textContent,'');assert.equal(painel.hidden,true);
});
