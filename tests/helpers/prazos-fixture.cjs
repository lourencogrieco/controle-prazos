const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const filters=fs.readFileSync('js/ng-prazos/filtros.js','utf8');
async function setup(user='lourenco', {allowUpdates=false, onWrite, taskOverrides={}} = {}) {
  const elements=new Map(),requests=[],timers=[];let now='2026-12-07T15:00:00Z';
  class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return Date.parse(now);}}
  function el(id){if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:false,disabled:false,dataset:{},events:{},style:{},classList:{add(){},remove(){},toggle(){},contains(){return true;}},setAttribute(){},querySelectorAll(){return [];},addEventListener(k,f){this.events[k]=f;},replaceChildren(){},getClientRects(){return [{}];}});return elements.get(id);}
  const root=el('ng-prazos-preview');root.querySelector=s=>el(s);root.querySelectorAll=()=>[];
  const data={user:{id:user,name:'Usuário de exemplo',perfil:'socio_fundador'},lawyers:{lourenco:'Lourenço',lucca:'Lucca',jeronimo:'Jerônimo'},tasks:[
    {id:'own',version:1,title:'Prazo próprio hoje',lawyer:user,due:'2026-12-07',phase:'Pendente',sync:'synced'},
    {id:'other',title:'Outro responsável hoje',lawyer:user==='lucca'?'jeronimo':'lucca',due:'2026-12-07',phase:'Pendente',sync:'synced'},
    {id:'done',title:'Concluído hoje',lawyer:user,due:'2026-12-07',phase:'Concluído',sync:'synced'},
    ...Array.from({length:12},(_,i)=>({id:'next-'+i,title:'Prazo do outro dia '+i,lawyer:user,due:'2026-12-09',phase:'Pendente',sync:'synced'}))
  ],publications:[],distributions:[],filings:[],meta:{},deadline_decisions:[]};
  Object.assign(data.tasks[0],taskOverrides);
  const before=JSON.stringify(data);
  const ctx={FormData:class extends Map {constructor(form){super(Object.entries(form.fields));}getAll(key){return [].concat(this.get(key) || []);}},crypto:require('node:crypto').webcrypto,window:{},document:{getElementById:el,visibilityState:'visible'},Date:Clock,Intl,AbortController,AbortSignal,console,templatePrazosEscritorio:()=>'',db:{auth:{async getSession(){return {data:{session:{access_token:'fixture'}}};}}},fetch:async(url,options)=>{
    const body=options.body?JSON.parse(options.body):undefined;
    requests.push({url,method:options.method,body});
    const path=new URL(url,'https://fixture.test').searchParams.get('path');
    if(options.method==='POST') {
      assert.equal(allowUpdates,true,'Filtro não pode escrever no backend');
      return onWrite?onWrite(body,path):{ok:true,json:async()=>({ok:true,sync:'pending'})};
    }
    return {ok:true,json:async()=>path?.startsWith('history/')?{history:[]}:structuredClone(data)};
  },setInterval:fn=>{timers.push(fn);return 1;},clearInterval(){}};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync('js/produtividade.js','utf8'),ctx);vm.runInContext(filters,ctx);vm.runInContext(fs.readFileSync('js/intimacoes-unificadas.js','utf8'),ctx);vm.runInContext(fs.readFileSync('js/ng-prazos.js','utf8'),ctx);
  ctx.window.NGPrazos.mount('12311f74-21af-4a72-9b60-6a06399e7f87');
  const settle=()=>new Promise(resolve=>setImmediate(resolve));await settle();
  const change=(id,value)=>{el(id).value=value;el(id).events.change();};
  return {ctx,el,data,before,requests,timers,settle,change,midnight(){now='2026-12-08T04:00:00Z';}};
}


module.exports={setup};
