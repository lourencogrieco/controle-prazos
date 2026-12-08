const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('consulta páginas da empresa por ID, ordena por prazo e descarta a leitura parcial em caso de erro', async () => {
  const fonte = fs.readFileSync('js/mappers.js','utf8');
  const linhas = Array.from({length:1234}, (_,i) => ({
    id:String(i).padStart(5,'0'), prazo:i%2 ? '2026-12-09' : '2026-12-08'
  }));
  const cursores = [];
  let falha = false;
  const db = {from(tabela) {
    assert.equal(tabela,'prazos_lhub');
    let cursor = '';
    return {
      select() {return this;},
      eq(c,v) {assert.deepEqual([c,v],['empresa_id','teste']);return this;},
      order(c) {assert.equal(c,'id');return this;},
      limit(v) {assert.equal(v,500);return this;},
      gt(c,v) {assert.equal(c,'id');cursor=v;return this;},
      then(resolve) {
        cursores.push(cursor);
        resolve(falha && cursor ? {error:'falha de leitura'} :
          {data:linhas.filter(l=>l.id>cursor).slice(0,500),error:null});
      }
    };
  }};
  const ctx = {db};
  vm.runInNewContext(fonte.slice(fonte.indexOf('async function carregarSolicitacoesDoEscritorio'),fonte.indexOf('async function carregarEventosAgenda')),ctx);
  const resultado = await ctx.carregarSolicitacoesDoEscritorio('teste');
  assert.deepEqual(cursores,['','00499','00999']);
  assert.equal(new Set(resultado.data.map(l=>l.id)).size,linhas.length);
  assert.equal(resultado.data[0].prazo,'2026-12-08');
  assert.equal(resultado.data.at(-1).prazo,'2026-12-09');
  falha = true;
  assert.equal((await ctx.carregarSolicitacoesDoEscritorio('teste')).data,null);
});

test('quadro pessoal inclui corresponsáveis e mantém os encerrados fora da lista diária', () => {
  const elementos = new Map();
  function el(id) {
    if (!elementos.has(id)) elementos.set(id, {value:'',style:{},innerHTML:'',addEventListener(){}});
    return elementos.get(id);
  }
  const ana = {nome:'Ana Souza'}, bia = {nome:'Bia Silva'};
  const item = (id, responsavel, status) => ({id, cliente:id, responsavel, status, prazoFatal:'2026-12-08'});
  const state = {user:{id:'a'}, empresaId:'teste', meuPerfil:ana, usuarios:[ana,bia], prazos:[
    item('compartilhado','ANA SOUZA; Bia Silva','Pendente'), item('da-bia','Bia Silva','Pendente'),
    ...Array.from({length:14},(_,i)=>item('encerrado'+i,'Ana Souza','Concluído'))
  ]};
  const ctx = {state, document:{getElementById:el,querySelectorAll:()=>[]},daysUntil:()=>10,registerTouchKanban(){},
    avatarGroup:()=>'', escHtml:String,escAttr:String,formatDate:String,statusClass:()=>''};
  const tarefas = fs.readFileSync('js/tarefas.js','utf8');
  vm.runInNewContext(tarefas.slice(tarefas.indexOf('function normalizarResponsavelTarefa'),tarefas.indexOf('let _tarefasFiltroSessao')),ctx);
  vm.runInContext(fs.readFileSync('js/atividades.js','utf8'),ctx);
  ctx.renderAtividades();
  assert.equal(el('filtroResponsavel').value,'meu');
  assert.match(el('colunaPendentes').innerHTML,/compartilhado/);
  assert.doesNotMatch(el('colunaPendentes').innerHTML,/da-bia/);
  assert.match(el('colunaConcluidos').innerHTML,/Ver histórico/);
  assert.doesNotMatch(el('colunaConcluidos').innerHTML+el('tabelaPrazos').innerHTML,/encerrado/);
  vm.runInContext('paginasEncerradas.colunaConcluidos = 1; renderAtividades()',ctx);
  assert.equal((el('colunaConcluidos').innerHTML.match(/<article /g)||[]).length,10);
  vm.runInContext('paginasEncerradas.colunaConcluidos = 2; renderAtividades()',ctx);
  assert.equal((el('colunaConcluidos').innerHTML.match(/<article /g)||[]).length,4);
  el('filtroResponsavel').value='';ctx.refiltrarSolicitacoes();
  assert.match(el('colunaPendentes').innerHTML,/da-bia/);
  el('filtroResponsavel').value='pessoa:bia silva';ctx.refiltrarSolicitacoes();
  assert.equal(el('countConcluidos').textContent,0);
  assert.match(el('colunaPendentes').innerHTML,/compartilhado/);
  ctx.renderAtividades(true);
  assert.equal(el('filtroResponsavel').value,'meu');
});
