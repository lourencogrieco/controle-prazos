const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Only SELECT is available in this fixture. No database, deadline or agent runs.
const row = (id, cliente='Cliente de exemplo') => ({id,numero:'10/2026-'+id,cliente,parteContraria:'Parte contrária',processo:'1234567-00.2026.8.26.0001',tipoServico:'Judicial',servico:'Ação'});
function setup(reply=()=>({data:[row('one')],count:1,error:null})) {
  const elements=new Map(),calls=[],opened=[],rebuilds=[];
  function el(id) {
    if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',disabled:false,events:{},addEventListener(name,fn){this.events[name]=fn;}});
    return elements.get(id);
  }
  const state={empresaId:'office',pastas:[],prazos:[{id:'deadline',status:'Pendente'}],tarefas:[{id:'task'}]};
  const ctx={state,document:{getElementById:el,querySelectorAll:()=>[]},db:{from(table){
    const call={table};calls.push(call);
    const q={select(...v){call.select=v;return q;},eq(...v){call.eq=v;return q;},order(...v){(call.orders??=[]).push(v);return q;},or(v){call.or=v;(call.filters??=[]).push(v);return q;},range(...v){call.range=v;return reply(call,calls.length);}};
    return q;
  }},dbParaPasta:r=>({...r}),_stateUpsert(array,r){const i=array.findIndex(x=>x.id===r.id);if(i<0)array.push(r);else array[i]=r;},_reconstruirIndicePastas(){rebuilds.push(true);},abrirPasta:n=>opened.push(n),escAttr:escapeHtml,escHtml:escapeHtml};
  vm.createContext(ctx);
  const core=fs.readFileSync('js/core.js','utf8');
  vm.runInContext(core.slice(core.indexOf('function postgrestIlikeTerm('),core.indexOf('\n}',core.indexOf('function postgrestIlikeTerm('))+2),ctx);
  let source;
  if(fs.existsSync('js/pastas/lista.js'))source=fs.readFileSync('js/pastas/lista.js','utf8');
  else { const s=fs.readFileSync('js/pastas.js','utf8');source=s.slice(s.indexOf('let pastaPagAtual'),s.indexOf('// PASTA DETAIL'));source=source.slice(0,source.lastIndexOf('// ─'));source+='\n'+s.slice(s.lastIndexOf("document.getElementById('pastaPgAnterior')"),s.indexOf('// ── Máscara de moeda')); }
  vm.runInContext(source,ctx);
  return {ctx,el,state,calls,opened,rebuilds,set:code=>vm.runInContext(code,ctx)};
}
function escapeHtml(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}

test('consulta é restrita à empresa, busca inclui processo e mantém faixa e ordem',async()=>{
  const s=setup();s.el('buscaPasta').value='  exemplo,%  ';s.set('pastaPagAtual=2;pastaLinhas=25');
  await s.ctx.carregarPastasPagina();
  assert.equal(s.calls[0].table,'pastas');assert.deepEqual(s.calls[0].eq,['empresa_id','office']);
  assert.deepEqual(s.calls[0].range,[25,49]);assert.deepEqual(s.calls[0].orders.map(([key,options])=>[key,options.ascending]),[['created_at',false],['id',true]]);
  assert.match(s.calls[0].or,/numero_processo.ilike.%exemplo  %/);
  assert.equal(s.calls[0].or.split(',').length,5);
  assert.equal(s.state.prazos[0].status,'Pendente');assert.equal(s.state.tarefas.length,1);
});

test('lista mantém seleção de página, totais e escape de conteúdo',async()=>{
  const s=setup(()=>({data:[row('one','<script>externo</script>')],count:21}));
  s.set('pastaPagAtual=2');await s.ctx.renderPastaList();
  assert.match(s.el('tabelaPastasBody').innerHTML,/&lt;script&gt;/);
  assert.equal(s.el('pastasPaginacaoInfo').textContent,'Exibindo 11 - 20 de 21 • Página');
  assert.equal(s.el('pastaTotalPaginas').textContent,'de 3');
  assert.equal(s.el('pastaPgAnterior').disabled,false);assert.equal(s.el('pastaPgProxima').disabled,false);
});

test('busca vazia e fim da paginação não inventam linhas ou outra página',async()=>{
  const s=setup(()=>({data:[],count:0}));await s.ctx.renderPastaList();
  assert.match(s.el('tabelaPastasBody').innerHTML,/Nenhuma pasta encontrada/);
  assert.equal(s.el('pastasPaginacaoInfo').textContent,'Exibindo 0 - 0 de 0 • Página');
  assert.equal(s.el('pastaPgAnterior').disabled,true);assert.equal(s.el('pastaPgProxima').disabled,true);
});

test('redução da quantidade corrige página fora do intervalo e consulta a página correta',async()=>{
  const s=setup((call,i)=>({data:i===1?[]:[row('one')],count:1}));s.set('pastaPagAtual=3');
  await s.ctx.renderPastaList();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(s.calls.map(c=>c.range),[[20,29],[0,9]]);
  assert.equal(s.el('pastaPgProxima').disabled,true);
});

test('falha é visível e não remove pastas nem prazos do estado',async()=>{
  const s=setup(()=>({error:{message:'<falha externa>'}}));s.state.pastas=[row('saved')];
  await s.ctx.renderPastaList();
  assert.match(s.el('tabelaPastasBody').innerHTML,/Erro ao carregar pastas: &lt;falha externa&gt;/);
  assert.equal(s.state.pastas[0].id,'saved');assert.equal(s.state.prazos[0].status,'Pendente');
});

test('busca e quantidade por página reiniciam a paginação',async()=>{
  const s=setup();s.set('pastaPagAtual=3');s.el('buscaPasta').events.input();
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(s.calls.at(-1).range,[0,9]);
  s.set('pastaPagAtual=2');s.el('pastaLinhasPorPagina').events.change({target:{value:'50'}});
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(s.calls.at(-1).range,[0,49]);
});

test('limpar filtros volta à primeira página sem busca nem classificação', async () => {
  const s = setup();
  s.el('buscaPasta').value = 'cliente';
  s.el('filtroClassificacaoPasta').value = '13';
  s.set('pastaPagAtual=2; pastaLinhas=25');
  await s.el('limparFiltrosPastas').events.click();
  assert.equal(s.el('buscaPasta').value, '');
  assert.equal(s.el('filtroClassificacaoPasta').value, '');
  assert.equal(s.set('pastaPagAtual'), 1);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].filters, undefined);
  assert.deepEqual(s.calls[0].range, [0, 24]);
});

test('resposta antiga não sobrescreve nem a tela nem a pasta em memória',async()=>{
  const pending=[];const s=setup(()=>new Promise(resolve=>pending.push(resolve)));
  const old=s.ctx.renderPastaList(),recent=s.ctx.renderPastaList();
  pending[1]({data:[row('same','Nome atualizado')],count:1});await recent;
  pending[0]({data:[row('same','Nome antigo')],count:1});await old;
  assert.match(s.el('tabelaPastasBody').innerHTML,/Nome atualizado/);
  assert.equal(s.state.pastas.find(p=>p.id==='same').cliente,'Nome atualizado');
  assert.equal(s.rebuilds.length,1);
});

test('consulta iniciada em outra empresa não adiciona dados ao estado atual',async()=>{
  let finish;const s=setup(()=>new Promise(resolve=>finish=resolve));
  const loading=s.ctx.renderPastaList();s.state.empresaId='other-office';
  finish({data:[row('old-office')],count:1});await loading;
  assert.equal(s.state.pastas.length,0);assert.equal(s.rebuilds.length,0);
  assert.doesNotMatch(s.el('tabelaPastasBody').innerHTML,/10\/2026-old-office/);
});

test('classificação identifica o código pelo cadastro da área e aceita numeração antiga', async () => {
  const pasta = { ...row('exemplo'), numero: '13/2026-1', areaId: 'publico' };
  const s = setup(() => ({ data: [pasta], count: 1 }));
  s.state.tiposPasta = [
    { codigo: 13, nome: 'Individual APADEP', areaId: 'publico' },
    { codigo: 13, nome: 'Outra classificação', areaId: 'civel' }
  ];
  await s.ctx.renderPastaList();
  assert.match(s.el('tabelaPastasBody').innerHTML, /13 · Individual APADEP/);
  assert.equal(s.ctx.classificacaoDaPasta({ ...pasta, areaId: null }), 'Código 13');
  assert.equal(s.ctx.classificacaoDaPasta({ numero: 'Legado' }), '');
});

test('classificação por nome, código e prefixo legado combina com a busca antes de paginar', async () => {
  const s = setup();
  s.state.tiposPasta = [
    {codigo:13, nome:'Individual APADEP', areaId:'publico'},
    {codigo:14, nome:'APADEP - COLETIVA', areaId:'publico'}
  ];
  const campo = s.el('filtroClassificacaoPasta');
  campo.value = 'Individuais APADEP';
  s.el('buscaPasta').value = 'cliente';
  s.set('pastaPagAtual=2');
  await s.ctx.carregarPastasPagina();
  const busca = s.calls.at(-1);
  assert.deepEqual(busca.range,[10,19]);
  assert.match(busca.filters[0], /codigo_tipo.eq.13/);
  assert.match(busca.filters[0], /codigo_tipo.is.null,numero.match/);
  assert.doesNotMatch(busca.filters[0], /codigo_tipo.eq.14/);
  assert.match(busca.filters[1], /cliente.ilike/);
  campo.value = '14';
  campo.events.input();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(s.calls.at(-1).range,[0,9]);
  assert.match(s.calls.at(-1).filters[0],/codigo_tipo.eq.14/);
  campo.value = 'inexistente';
  await s.ctx.renderPastaList();
  assert.match(s.el('pastasPaginacaoInfo').textContent,/de 0/);
  campo.value = '';
  await s.ctx.carregarPastasPagina();
  assert.equal(s.calls.at(-1).filters.length,1);
});

test('relatório da segunda página exporta todos os resultados da classificação e mantém a página',async()=>{
  const todas=Array.from({length:49},(_,i)=>({...row(i+1),numero:'13/2026-'+(i+1),codigoTipo:13}));
  const s=setup(call=>({data:todas.slice(call.range[0],call.range[1]+1),count:todas.length}));
  s.state.tiposPasta=[{codigo:13,nome:'Individual APADEP',areaId:'publico'}];
  s.el('filtroClassificacaoPasta').value='Individuais APADEP';
  s.el('buscaPasta').value='cliente';
  s.set('pastaPagAtual=2');
  let csv;
  s.ctx.exportarCSV=linhas=>{csv=linhas;};
  await s.el('btnRelatorioPastas').events.click();
  assert.equal(csv.length,49);
  assert.equal(new Set(csv.map(p=>p.id)).size,49);
  assert.ok(csv.every(p=>p.classificacao==='13 · Individual APADEP'));
  assert.match(s.calls[0].filters[0],/codigo_tipo.eq.13/);
  assert.match(s.calls[0].filters[1],/cliente.ilike/);
  assert.equal(s.calls[0].range[0],0);
  assert.equal(s.set('pastaPagAtual'),2);
});

test('relatório percorre lotes e não baixa um arquivo parcial se uma consulta falhar',async()=>{
  const total=503;
  for(const falha of [false,true]){
    const s=setup(call=>{
      const [ini,fim]=call.range;
      if(falha && ini>0)return {error:{message:'Falha de leitura'}};
      return {data:Array.from({length:Math.min(total,fim+1)-ini},(_,i)=>row(ini+i)),count:total};
    });
    let quantidade=0,aviso='';
    s.ctx.exportarCSV=d=>{quantidade=d.length;};
    s.ctx.toast=m=>{aviso=m;};
    await s.el('btnRelatorioPastas').events.click();
    assert.equal(quantidade,falha?0:503);
    assert.equal(aviso.includes('Falha de leitura'),falha);
    assert.equal(s.el('btnRelatorioPastas').disabled,false);
  }
});

test('situação, busca e classificação valem para a lista e o relatório de todas as páginas',async()=>{
  const s=setup(()=>({data:[{...row('A'),status:'arquivado'}],count:1}));
  s.el('buscaPasta').value='exemplo';
  s.el('filtroClassificacaoPasta').value='10';
  s.el('filtroSituacaoPasta').value='arquivado';
  s.set('pastaPagAtual=3');
  await s.el('filtroSituacaoPasta').events.change();
  assert.equal(s.set('pastaPagAtual'),1);
  assert.deepEqual(s.calls[0].eq,['status','arquivado']);
  assert.match(s.el('tabelaPastasBody').innerHTML,/Arquivada/);
  let csv;
  s.ctx.exportarCSV=linhas=>{csv=linhas;};
  await s.ctx.gerarRelatorioPastas();
  assert.deepEqual(s.calls.at(-1).eq,['status','arquivado']);
  assert.deepEqual(s.calls.at(-1).filters,s.calls[0].filters);
  assert.equal(csv[0].situacao,'Arquivada');
  await s.el('limparFiltrosPastas').events.click();
  assert.equal(s.el('filtroSituacaoPasta').value,'');
  assert.deepEqual(s.calls.at(-1).eq,['empresa_id','office']);
});
