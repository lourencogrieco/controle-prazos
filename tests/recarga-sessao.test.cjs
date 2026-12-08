const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('a notificação de login termina antes da consulta e sair cancela a entrada agendada', async () => {
  let handler, timer, logins=0, reloads=0;
  const ctx = {
    location:{hash:'',search:'',reload(){reloads++}}, URLSearchParams,
    state:{user:null}, setTimeout(fn){timer=fn;return 1}, clearTimeout(){timer=null},
    db:{auth:{onAuthStateChange(fn){handler=fn},async getSession(){return {data:{session:null}}}}},
    document:{getElementById(){return {addEventListener(){}}},querySelectorAll(){return []}},
    window:{addEventListener(){}},console,
  };
  vm.createContext(ctx);
  const src=fs.readFileSync('js/auth.js','utf8');
  vm.runInContext(src.slice(0,src.indexOf('function exibirRecuperacaoSenha')),ctx);
  ctx.onLogin=async()=>{logins++};
  ctx.mostrarLogin=()=>{};
  await ctx.inicializar();
  assert.equal(handler('SIGNED_IN',{user:{id:'um'}}),undefined);
  assert.equal(logins,0);
  await timer();assert.equal(logins,1);
  handler('SIGNED_IN',{user:{id:'um'}});
  ctx.state.user={id:'um'};
  handler('SIGNED_OUT');assert.equal(timer,null);assert.equal(reloads,1);
});

test('falha de leitura mantém pastas, clientes e tarefas e impede cadastro derivado', async () => {
  const state={empresaId:'teste',prazos:[],pastas:[{id:'p'}],clientes:[{id:'c'}],tarefas:[{id:'t'}]};
  const error={message:'falha simulada'};
  const query = new Proxy({then(resolve){resolve({error,data:null})}}, {get(t,k,r){return k==='then'?t.then:()=>r}});
  let derived=0; const messages=[];
  const ctx={state,console:{warn(){}},db:{from:()=>query,rpc:async()=>({})},
    _cacheGet:()=>null,toast:s=>messages.push(s),_reconstruirIndicePastas(){},agendaEventos:[],window:{},
    sincronizarClientesDerivados(){derived++}};
  for (const n of ['Dashboard','NavBadges','PastaList','TarefasAba','IntimacoesAba','Calendario','Financeiro']) ctx['render'+n]=()=>{};
  ctx.popularSelectsPastas=()=>{};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync('js/mappers.js','utf8'),ctx);
  ctx.carregarDadosSecundarios=()=>{};
  await ctx.carregarDados();
  assert.deepEqual(state.pastas,[{id:'p'}]);assert.deepEqual(state.tarefas,[{id:'t'}]);
  assert.deepEqual(state.clientes,[{id:'c'}]);assert.equal(derived,0);
  assert.ok(messages.length);
});

test('trocar de escritório durante a consulta de cliente impede o cadastro no novo escritório', async()=>{
  let finish,inserts=0;
  const ctx={supabase:{createClient:()=>({from(){return {select(){return this},eq(){return this},ilike(){return this},
    limit(){return new Promise(r=>finish=r)},insert(){inserts++;throw Error('gravação indevida')}}}})}};
  vm.createContext(ctx);
  const src=fs.readFileSync('js/core.js','utf8');
  vm.runInContext(src.slice(0,src.indexOf('function formatDate(')),ctx);
  vm.runInContext("state.empresaId='a'",ctx);
  const result=ctx.garantirClienteCadastro('Exemplo');
  vm.runInContext("state.empresaId='b'",ctx);finish({data:[]});
  assert.equal(await result,null);assert.equal(inserts,0);
});

test('paginar pastas preserva o índice recursal e a mudança de empresa o descarta',()=>{
  const ctx={supabase:{createClient:()=>({})}};
  vm.createContext(ctx);
  const source=fs.readFileSync('js/core.js','utf8');
  vm.runInContext(source.slice(0,source.indexOf('function formatDate(')),ctx);
  vm.runInContext("state.empresaId='A';state.pastas=[{id:'p'}]",ctx);
  ctx._reconstruirIndicePastas([{pasta_id:'p',numero_processo:'12345'}]);
  ctx._reconstruirIndicePastas();
  assert.equal(ctx._pastaPorProcesso('12345').id,'p');
  vm.runInContext("state.empresaId='B'",ctx);
  ctx._reconstruirIndicePastas();
  assert.equal(ctx._pastaPorProcesso('12345'),null);
});
