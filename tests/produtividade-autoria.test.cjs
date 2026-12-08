const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('js/produtividade.js','utf8');
const usuarios=[{user_id:'auth-a',nome:'Lucca Blois',email:'lucca@ngadvogados.com.br'},{user_id:'auth-b',nome:'José Jerônimo Nogueira de Lima',email:'jeronimo@ngadvogados.com.br'}];
function context(){const c={Intl,Date};vm.createContext(c);vm.runInContext(source,c);return c;}
test('autor é conta autenticada, sem fallback para responsáveis ou dupla atribuição',()=>{
 const c=context();
 const r={responsavel:'Lucca Blois;José Jerônimo Nogueira de Lima',concluidoPor:'auth-b',concluidoNome:'José Jerônimo Nogueira de Lima'};
 assert.equal(c.autoriaConclusao(r,usuarios).id,'jeronimo');
 assert.equal(c.autoriaConclusao({...r,concluidoPor:''},usuarios).id,'sem-autoria');
 assert.equal(c.autoriaConclusao({completed_by:'lhub:auth-a'},usuarios).id,'lucca');
 assert.equal(c.diaConclusaoProdutividade({completed_at:'2026-12-08T01:00:00Z'}),'2026-12-07');
});

test('painel conta uma conclusão por registro e autor, mesmo com dois responsáveis, replay e registros antigos',()=>{
 const c=context(),elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',style:{},addEventListener(){}});return elements.get(id);};
 const r={id:'one',responsavel:'Lucca Blois;José Jerônimo Nogueira de Lima',status:'Concluído',concluidoPor:'auth-b'};
 c.state={meuPerfil:{perfil:'socio_fundador'},usuarios,tarefas:[],prazos:[r,r,{...r,id:'old',concluidoPor:''}]};
 c.window={};c.document={getElementById:el};c.daysUntil=()=>0;c.escHtml=String;c.initials=()=>'';
 vm.runInContext(fs.readFileSync('js/dashboard.js','utf8'),c);c.renderDashProdutividade();
 const html=el('dashProdTable').innerHTML;
 assert.match(html,/José Jerônimo Nogueira de Lima/);assert.match(html,/Autoria não identificada/);
 assert.doesNotMatch(html,/Lucca Blois/);
 const totals=[...html.matchAll(/prod-num prod-num--ok">(\d+)/g)].map(m=>Number(m[1]));
 assert.equal(totals.reduce((a,b)=>a+b,0),2,'Um registro confirmado e outro sem autoria; duplicata de ID não soma');
 c.state.prazos=[{...r,status:'Pendente'}];c.renderDashProdutividade();
 assert.match(el('dashProdTable').innerHTML,/Lucca Blois/);assert.match(el('dashProdTable').innerHTML,/José Jerônimo/);
 assert.ok([...el('dashProdTable').innerHTML.matchAll(/prod-num prod-num--ok">(\d+)/g)].every(m=>m[1]==='0'));
});

const {setup}=require('./helpers/prazos-fixture.cjs');
test('aba produtividade inclui baixa nativa pelo autor e data efetiva, sem copiar ou gravar',async()=>{
 const s=await setup();s.data.tasks=[];
 s.ctx.state={usuarios,prazos:[{id:'joint',cliente:'Exemplo',tipoPrazo:'Manifestar',prazoFatal:'2026-12-15',responsavel:'Lucca Blois;José Jerônimo Nogueira de Lima',status:'Concluído',concluidoPor:'auth-b',concluidoEm:'2026-12-07T15:00:00Z'}]};
 await s.timers[0]();await s.settle();s.change('#ngp-lawyer','');
 await s.el('ng-prazos-preview').events.click({target:{closest:()=>({dataset:{view:'produtividade'},hasAttribute:()=>false})}});
 const html=s.el('#productivity').innerHTML;
 const cards=[...html.matchAll(/<article class="productivity-card">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
 const card=name=>cards.find(x=>x.includes(name));
 assert.match(card('José Jerônimo'),/Prazos concluídos<\/dt><dd>1<\/dd>/);
 assert.match(card('Lucca'),/Prazos concluídos<\/dt><dd>0<\/dd>/);
 assert.equal(s.requests.filter(r=>r.method==='POST').length,0);
 const before=JSON.stringify(s.ctx.state);s.ctx.window.NGPrazos.refreshNative();assert.equal(JSON.stringify(s.ctx.state),before);
});

test('troca rápida de situação usa autoria devolvida pelo banco, e não os dois responsáveis',async()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{value:'',events:{},addEventListener(k,f){this.events[k]=f;}});return elements.get(id);};
 const saved={id:'task',status:'concluida',responsavel:'Pessoa Um;Pessoa Dois',concluido_por:'auth-b',concluido_nome:'Pessoa Dois',concluido_em:'2026-12-08T12:00:00Z'};
 const calls=[];const q={update(body){calls.push(body);return this;},eq(){return this;},select(){return this;},async single(){return {data:saved,error:null};}};
 const c={state:{empresaId:'office',tarefas:[{id:'task',status:'Pendente',responsavel:saved.responsavel}]},document:{getElementById:el,querySelector:()=>null},db:{from:()=>q},dbParaTarefa:r=>({id:r.id,status:'Concluída',concluidoPor:r.concluido_por,concluidoNome:r.concluido_nome}),_stateUpsert:(arr,r)=>{arr[0]=r;},toast:()=>{},renderDashboard:()=>{},registerTouchKanban(){},Date};
 vm.createContext(c);vm.runInContext(fs.readFileSync('js/tarefas.js','utf8'),c);c.renderTarefasAba=()=>{};
 await c.alterarStatusTarefa('task','concluida');
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{status:'concluida'}],'Não envia autoria escolhida no navegador');
 assert.equal(c.state.tarefas[0].concluidoPor,'auth-b');
});
