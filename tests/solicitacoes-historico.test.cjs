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

const {setup} = require('./helpers/prazos-fixture.cjs');

test('consulta única conserva cancelamentos e exporta todas as páginas do filtro', async () => {
  const s = await setup();
  const nativo = {id:'antigo', cliente:'Exemplo', status:'Cancelado', prazoFatal:'2026-12-09', responsavel:'Lourenço Grieco Neto'};
  s.ctx.state = {usuarios:[], prazos:[nativo], pastas:[], tarefas:[]};
  const click = dataset => s.el('ng-prazos-preview').events.click({target:{closest:()=>({dataset,hasAttribute:()=>false})}});
  s.change('#ngp-week','atual');
  assert.equal(s.el('#ngp-open').textContent,13);
  assert.doesNotMatch(s.el('#ngp-rows').innerHTML,/native:antigo/);
  let csv;
  s.ctx.exportarCSV = rows => {csv=rows;};
  await s.el('ng-prazos-preview').events.click({target:{closest:()=>({id:'export-tasks',dataset:{},hasAttribute:()=>false})}});
  assert.equal(csv.length,13);
  await click({view:'cancelados'});
  assert.equal(s.el('#ngp-count').textContent,'1 registro');
  assert.match(s.el('#ngp-rows').innerHTML,/native:antigo/);
  await click({open:'native:antigo'});
  assert.match(s.el('#ngp-detail').innerHTML,/Editar prazo/);
  assert.ok(s.requests.every(r=>r.method==='GET'));
});

test('outra empresa consulta somente os próprios dados nativos sem chamar a VPS da NG', async () => {
  const s=await setup();
  s.ctx.state={usuarios:[{nome:'Exemplo'}],meuPerfil:{nome:'Exemplo'},pastas:[],tarefas:[],prazos:[
    {id:'local',cliente:'Teste local',status:'Pendente',responsavel:'Exemplo',prazoFatal:'2026-12-07'}
  ]};
  const antes=s.requests.length;
  s.ctx.window.NGPrazos.mount('outra-empresa');
  assert.equal(s.ctx.window.NGPrazos.active,false);
  assert.match(s.el('#ngp-rows').innerHTML,/Teste local/);
  assert.doesNotMatch(s.el('#ngp-rows').innerHTML,/Prazo próprio hoje/);
  assert.equal(s.requests.length,antes);
});
