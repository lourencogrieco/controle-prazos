// Ordenação por vencimento em Minhas atividades → Prazos, só com dados fictícios e sem gravações.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/prazos-fixture.cjs');
const filters=fs.readFileSync('js/ng-prazos/filtros.js','utf8');
const ids=a=>Array.from(a,r=>r.id);
function helpers(){const ctx={};vm.createContext(ctx);vm.runInContext(filters,ctx);return ctx;}

const t=(id,due,final_due,extra={})=>({id,title:'Fictício '+id,lawyer:'lourenco',due,final_due,phase:'Pendente',sync:'synced',...extra});
// 21 prazos abertos do usuário (3 páginas de 10) + 1 nativo, com empates, virada de ano e sem prazo final.
function fixture(){
  return [
    t('ano-30','2026-12-20','2026-12-30'), t('ano-02','2026-12-21','2027-01-02'), t('ano-31','2026-12-22','2026-12-31'),
    t('empate-b','2026-12-20','2027-01-05'), t('empate-a','2026-12-18','2027-01-05'),
    t('sem-final-10','2026-12-10',''), t('sem-final-01','2026-12-01',null),
    ...Array.from({length:14},(_,i)=>t('fev-'+String(i+1).padStart(2,'0'),'2027-01-'+String(i+10),'2027-02-'+String(i+1).padStart(2,'0'))),
    t('concluido-b','2026-12-05','2027-03-01',{phase:'Concluído'}), t('concluido-a','2026-12-06','2026-12-15',{phase:'Concluído'}),
    t('outro-resp','2026-12-02','2026-12-29',{lawyer:'lucca'}),
  ];
}
const nativo={id:'nat-1',cliente:'Cliente fictício',tipoPrazo:'Nativo fictício',dataInterna:'2026-12-28',prazoFatal:'2027-01-01',
  responsavel:'Lourenço Grieco Neto',status:'Pendente',processo:'0000000-00.2099.8.26.0000'};
const titulos=s=>[...s.el('#ngp-rows').innerHTML.matchAll(/class="ngp-providencia"[^>]*>([^<]*)</g)].map(m=>m[1].replace(/^Fictício /,''));
const proxima=s=>s.el('ng-prazos-preview').events.click({target:{closest:()=>({disabled:false,hasAttribute:()=>false,dataset:{page:'next'}})}});
async function todasAsPaginas(s){const out=[...titulos(s)];while(s.el('[data-page=next]').disabled===false){await proxima(s);out.push(...titulos(s));}return out;}

async function preparado(){
  const s=await setup('lourenco');
  s.data.tasks=fixture();
  s.ctx.state={prazos:[structuredClone(nativo)],usuarios:[]};
  const antes=JSON.stringify({tasks:s.data.tasks,state:s.ctx.state});
  await s.timers[0]();await s.settle();
  s.change('#ngp-week','all');
  return {s,antes};
}

test('função pura: padrão = data interna; vencimento usa prazo final, empates pela ordem padrão, sem prazo final no fim',()=>{
  const c=helpers();
  const lista=[t('x','2026-12-03','2027-01-01'),t('sem','2026-12-01',''),t('y','2026-12-02','2026-12-31'),t('z','2026-12-01','2027-01-01')];
  const copia=JSON.stringify(lista);
  assert.deepEqual(ids(c.ordenarPrazosPorVencimento(lista)),['sem','z','y','x']);
  assert.deepEqual(ids(c.ordenarPrazosPorVencimento(lista,'vencimento-proximo')),['y','z','x','sem']);
  assert.deepEqual(ids(c.ordenarPrazosPorVencimento(lista,'vencimento-distante')),['z','x','y','sem']);
  assert.deepEqual(ids(c.ordenarPrazosPorVencimento(lista,'valor-desconhecido')),['sem','z','y','x']);
  assert.equal(JSON.stringify(lista),copia,'não altera a lista original');
  assert.equal(c.ordenarPrazosPorVencimento([],'vencimento-proximo').length,0);
});

test('ordem padrão continua sendo a atual e a seleção vale para todas as páginas',async()=>{
  const {s,antes}=await preparado();
  assert.equal(s.el('#ngp-order').value,'');
  assert.equal(s.el('#ngp-open').textContent,22);assert.equal(s.el('#ngp-count').textContent,'22 registros');
  assert.equal(s.el('#ngp-page').textContent,'1 de 3');
  const padrao=await todasAsPaginas(s);
  assert.deepEqual(padrao.slice(0,4),['sem-final-01','sem-final-10','empate-a','ano-30']);
  assert.equal(padrao.length,22);

  s.change('#ngp-order','vencimento-proximo');
  assert.equal(s.el('#ngp-page').textContent,'1 de 3','troca de ordem volta à primeira página');
  const proximo=await todasAsPaginas(s);
  assert.deepEqual(proximo.slice(0,7),['ano-30','ano-31','Nativo fictício','ano-02','empate-a','empate-b','fev-01']);
  assert.deepEqual(proximo.slice(-2),['sem-final-01','sem-final-10'],'sem prazo final no fim, pela data interna');
  assert.equal(new Set(proximo).size,22,'nenhum prazo some ou se repete entre páginas');

  s.change('#ngp-order','vencimento-distante');
  const distante=await todasAsPaginas(s);
  assert.deepEqual(distante.slice(0,2),['fev-14','fev-13']);
  assert.deepEqual(distante.slice(14,20),['empate-a','empate-b','ano-02','Nativo fictício','ano-31','ano-30']);
  assert.deepEqual(distante.slice(-2),['sem-final-01','sem-final-10']);

  assert.equal(JSON.stringify({tasks:s.data.tasks,state:s.ctx.state}),antes);
  assert.ok(s.requests.every(r=>r.method==='GET'),'ordenar não grava nada');
});

test('sem prazo final mostra a data interna e "—" no prazo final',async()=>{
  const {s}=await preparado();
  s.change('#ngp-order','vencimento-proximo');
  await proxima(s);await proxima(s);
  const html=s.el('#ngp-rows').innerHTML;
  assert.match(html,/Fictício sem-final-01[\s\S]*?01\/12\/2026<\/td>\s*<td[^>]*class="ngp-data">—<\/td>/);
});

test('filtros, contagens e sincronização preservam a ordem escolhida',async()=>{
  const {s}=await preparado();
  s.change('#ngp-order','vencimento-distante');
  s.change('#ngp-lawyer','');
  assert.equal(s.el('#ngp-order').value,'vencimento-distante');
  assert.equal(s.el('#ngp-open').textContent,23);assert.equal(s.el('#ngp-done').textContent,2);
  assert.equal(titulos(s)[0],'fev-14');
  s.change('#ngp-lawyer','meu');
  await proxima(s);
  await s.timers[0]();await s.settle();
  assert.equal(s.el('#ngp-order').value,'vencimento-distante','atualização periódica mantém a ordem');
  assert.equal(s.el('#ngp-week').value,'all');assert.equal(s.el('#ngp-lawyer').value,'meu');
  assert.equal(s.el('#ngp-open').textContent,22);
  s.el('#ngp-search').value='empate';s.el('#ngp-search').events.input();
  assert.deepEqual(titulos(s),['empate-a','empate-b']);assert.equal(s.el('#ngp-open').textContent,2);
  s.el('#ngp-search').value='';s.el('#ngp-search').events.input();
  s.change('#ngp-week','hoje');assert.equal(s.el('#ngp-open').textContent,0);
});

test('concluídos também seguem a ordem; outras listas escondem o seletor',async()=>{
  const {s}=await preparado();
  s.change('#ngp-order','vencimento-proximo');
  const clique=v=>s.el('ng-prazos-preview').events.click({target:{closest:()=>({disabled:false,hasAttribute:()=>false,dataset:{view:v}})}});
  await clique('concluidos');
  assert.deepEqual(titulos(s),['concluido-a','concluido-b']);
  assert.equal(s.el('#ngp-order-field').hidden,false);
  await clique('iniciais');
  assert.equal(s.el('#ngp-order-field').hidden,true);
});
