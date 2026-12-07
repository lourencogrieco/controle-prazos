const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const filters=fs.readFileSync('js/ng-prazos/filtros.js','utf8');
function helpers(){const ctx={};vm.createContext(ctx);vm.runInContext(filters,ctx);return ctx;}

test('dia e semana incluem limites, domingo e virada de mês/ano sem alterar datas',()=>{
  const c=helpers();
  const week=c.intervaloFiltroPrazos('atual','','2026-12-07');
  assert.equal(week.inicio,'2026-12-07');assert.equal(week.fim,'2026-12-13');
  for(const d of ['2026-12-07','2026-12-13'])assert.equal(c.dataNoFiltroPrazos(d,week),true);
  assert.equal(c.dataNoFiltroPrazos('2026-12-14',week),false);
  assert.equal(c.intervaloFiltroPrazos('atual','','2027-01-01').inicio,'2026-12-28');
  assert.equal(c.intervaloFiltroPrazos('mes-anterior','','2027-01-01').inicio,'2026-12-01');
  assert.equal(c.intervaloFiltroPrazos('mes','','2024-02-12').fim,'2024-02-29');
  assert.equal(c.dataNoFiltroPrazos('2026-12-09',c.intervaloFiltroPrazos('dia','2026-12-09','2026-12-07')),true);
  assert.equal(c.intervaloFiltroPrazos('dia','2026-02-30','2026-12-07'),null);
  assert.equal(c.dataNoFiltroPrazos('2026-12-07',c.intervaloFiltroPrazos('dia','','2026-12-07')),false);
});

async function setup(user='lourenco') {
  const elements=new Map(),requests=[],timers=[];let now='2026-12-07T15:00:00Z';
  class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}}
  function el(id){if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:false,disabled:false,dataset:{},events:{},style:{},classList:{add(){},remove(){},toggle(){},contains(){return true;}},setAttribute(){},querySelectorAll(){return [];},addEventListener(k,f){this.events[k]=f;},replaceChildren(){},getClientRects(){return [{}];}});return elements.get(id);}
  const root=el('ng-prazos-preview');root.querySelector=s=>el(s);root.querySelectorAll=()=>[];
  const data={user:{id:user,name:'Usuário de exemplo',perfil:'socio_fundador'},lawyers:{lourenco:'Lourenço',lucca:'Lucca',jeronimo:'Jerônimo'},tasks:[
    {id:'own',title:'Prazo próprio hoje',lawyer:user,due:'2026-12-07',phase:'Pendente',sync:'synced'},
    {id:'other',title:'Outro responsável hoje',lawyer:user==='lucca'?'jeronimo':'lucca',due:'2026-12-07',phase:'Pendente',sync:'synced'},
    {id:'done',title:'Concluído hoje',lawyer:user,due:'2026-12-07',phase:'Concluído',sync:'synced'},
    ...Array.from({length:12},(_,i)=>({id:'next-'+i,title:'Prazo do outro dia '+i,lawyer:user,due:'2026-12-09',phase:'Pendente',sync:'synced'}))
  ],publications:[],distributions:[],filings:[],meta:{},deadline_decisions:[]};
  const before=JSON.stringify(data);
  const ctx={window:{},document:{getElementById:el,visibilityState:'visible'},Date:Clock,Intl,AbortSignal,console,templatePrazosEscritorio:()=>'',db:{auth:{async getSession(){return {data:{session:{access_token:'fixture'}}};}}},fetch:async(url,options)=>{requests.push({url,method:options.method});assert.equal(options.method,'GET','Filtro não pode escrever no backend');return {ok:true,json:async()=>structuredClone(data)};},setInterval:fn=>{timers.push(fn);return 1;},clearInterval(){}};
  vm.createContext(ctx);vm.runInContext(filters,ctx);vm.runInContext(fs.readFileSync('js/ng-prazos.js','utf8'),ctx);
  ctx.window.NGPrazos.mount('12311f74-21af-4a72-9b60-6a06399e7f87');
  const settle=()=>new Promise(resolve=>setImmediate(resolve));await settle();
  const change=(id,value)=>{el(id).value=value;el(id).events.change();};
  return {ctx,el,data,before,requests,timers,settle,change,midnight(){now='2026-12-08T04:00:00Z';}};
}

test('abre em hoje/meus prazos para fundador e sócios, com contadores coerentes',async()=>{
  for(const user of ['lourenco','lucca','jeronimo']) {
    const s=await setup(user);
    assert.equal(s.el('#ngp-week').value,'hoje');assert.equal(s.el('#ngp-lawyer').value,'meu');
    assert.match(s.el('#ngp-rows').innerHTML,/Prazo próprio hoje/);assert.doesNotMatch(s.el('#ngp-rows').innerHTML,/Outro responsável|outro dia|Concluído hoje/);
    assert.equal(s.el('#ngp-open').textContent,1);assert.equal(s.el('#ngp-done').textContent,1);
    assert.equal(JSON.stringify(s.data),s.before);assert.equal(s.requests.length,1);
  }
});

test('dia/semana e todos/responsável combinam, reiniciam página e preservam filtro na atualização',async()=>{
  const s=await setup();
  s.change('#ngp-lawyer','');assert.equal(s.el('#ngp-open').textContent,2);
  s.change('#ngp-lawyer','lucca');assert.match(s.el('#ngp-rows').innerHTML,/Outro responsável hoje/);assert.equal(s.el('#ngp-done').textContent,0);
  s.change('#ngp-lawyer','meu');s.change('#ngp-week','dia');s.change('#ngp-day','2026-12-09');
  assert.equal(s.el('#ngp-day').hidden,false);assert.equal(s.el('#ngp-open').textContent,12);assert.equal(s.el('#ngp-page').textContent,'1 de 2');
  await s.el('ng-prazos-preview').events.click({target:{closest:()=>({disabled:false,hasAttribute:()=>false,dataset:{page:'next'}})}});
  assert.equal(s.el('#ngp-page').textContent,'2 de 2');
  s.change('#ngp-day','2026-12-10');assert.equal(s.el('#ngp-open').textContent,0);assert.equal(s.el('#ngp-page').textContent,'1 de 1');
  s.change('#ngp-week','atual');assert.equal(s.el('#ngp-day').hidden,true);assert.equal(s.el('#ngp-open').textContent,13);
  await s.timers[0]();await s.settle();assert.equal(s.el('#ngp-week').value,'atual');assert.equal(s.el('#ngp-lawyer').value,'meu');
  assert.equal(JSON.stringify(s.data),s.before);assert.ok(s.requests.every(r=>r.method==='GET'));
});

test('Hoje acompanha a virada do dia no fuso de São Paulo durante a sessão',async()=>{
  const s=await setup();s.midnight();await s.timers[0]();await s.settle();
  assert.match(s.el('#period-label').textContent,/08\/12\/2026/);assert.equal(s.el('#ngp-open').textContent,0);
});
