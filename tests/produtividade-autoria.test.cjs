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

test('a produtividade da equipe fica somente no painel central',()=>{
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('js/ng-prazos/template.js','utf8'),c);
 assert.doesNotMatch(c.templatePrazosEscritorio(),/produtividade|id="productivity"/i);
 assert.match(fs.readFileSync('index.html','utf8'),/id="dashProdutividade"/);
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
