const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',hidden:false,value:'',addEventListener(){},style:{},classList:{add(){},remove(){}}});return elements.get(id)};
class Clock extends Date {constructor(...args){super(...(args.length?args:['2026-12-07T15:00:00Z']));}}
let data={loaded:true,error:'',updatedAt:'2026-12-07T14:00:00Z',user:{id:'lourenco'},lawyers:{lourenco:'Lourenço',lucca:'Lucca',jeronimo:'Jerônimo'},tasks:[
 {id:'a',title:'Manifestação',due:'2026-12-07',phase:'Pendente',lawyer:'lourenco'},
 {id:'b',title:'Recurso vencido',due:'2026-12-04',phase:'Pendente',lawyer:'lucca'},
 {id:'c',title:'Concluído',due:'2026-12-09',phase:'Concluído',lawyer:'jeronimo'}]};
const state={meuPerfil:{perfil:'socio_fundador',nome:'Lourenço'},prazos:[{id:'legacy',status:'Pendente',prazoFatal:'2026-12-07',responsavel:'Lucca Blois'}],tarefas:[],pastas:[],intimacoes:[],cobrancas:[]};
const ctx={state,agendaEventos:[],window:{NGPrazos:{active:true,getDashboard:()=>data}},document:{getElementById:el},daysUntil:d=>Math.round((Date.parse(d)-Date.parse('2026-12-07'))/86400000),escHtml:String,escAttr:String,formatDate:String,initials:()=>'',Date:Clock,Intl,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('js/ng-prazos/filtros.js','utf8'),ctx);vm.runInContext(fs.readFileSync('js/agenda/filtro.js','utf8'),ctx);vm.runInContext(fs.readFileSync('js/produtividade.js','utf8'),ctx);vm.runInContext(fs.readFileSync('js/dashboard.js','utf8'),ctx);
ctx.renderDashboard();assert.equal(el('dashPrazosHoje').textContent,1);assert.equal(el('dashPrazosVencidos').textContent,0);assert.match(el('dashProximosPrazos').innerHTML,/Manifestação/);assert.doesNotMatch(el('dashProximosPrazos').innerHTML,/legacy|Concluído/);
const semanaTeste = [
  {id:'domingo',title:'Prazo de domingo',due:'2026-12-13',lawyer:'lourenco'},
  {id:'seguinte',title:'Segunda seguinte',due:'2026-12-14',lawyer:'lourenco'},
  {id:'equipe',title:'Prazo da equipe',due:'2026-12-08',lawyer:'lucca'}
].map(t => ({...t,phase:'Pendente'}));
data.tasks.push(...semanaTeste);
ctx.renderDashboard();
const listaSemanal = () => el('dashProximosPrazos').innerHTML;
assert.match(listaSemanal(), /Manifestação[\s\S]*Prazo de domingo[\s\S]*13\/12/);
assert.doesNotMatch(listaSemanal(), /Segunda seguinte|Prazo da equipe|Recurso vencido|Concluído/);
assert.equal(el('dashPrazosHoje').textContent, 1);
el('dashboardEscopo').value = 'todos';
ctx.renderDashboard();
assert.match(listaSemanal(), /Manifestação[\s\S]*Prazo da equipe[\s\S]*Prazo de domingo/);
assert.doesNotMatch(listaSemanal(), /Segunda seguinte|Recurso vencido|Concluído/);
data.tasks.splice(-semanaTeste.length);
el('dashboardEscopo').value = 'meu';
ctx.agendaEventos.push({id:'a',titulo:'Meu evento',responsavel:'Lourenço',data:'2026-12-07'}, {id:'b',titulo:'Evento alheio',responsavel:'Lucca Blois',data:'2026-12-07'});
ctx.renderDashboard(); assert.match(el('dashAgendaSemana').innerHTML,/Meu evento/); assert.doesNotMatch(el('dashAgendaSemana').innerHTML,/Evento alheio/);
// All-team scope changes ownership only, never the date or stored rows.
const before=JSON.stringify(data);el('dashboardEscopo').value='todos';ctx.renderDashboard();
assert.equal(el('dashPrazosVencidos').textContent,1);assert.equal(el('dashPrazosHoje').textContent,1);
assert.match(el('dashAgendaSemana').innerHTML,/Evento alheio/);assert.equal(JSON.stringify(data),before);
state.tarefas=[{responsavel:'Lourenço',status:'Em andamento',titulo:'Em execução'},{responsavel:'Lucca Blois',status:'Pendente',titulo:'Outra tarefa'}];
el('dashboardEscopo').value='meu';ctx.renderDashboard();assert.equal(el('dashTarefasPendentes').textContent,1);assert.match(el('dashTarefasLista').innerHTML,/Em execução/);assert.doesNotMatch(el('dashTarefasLista').innerHTML,/Outra tarefa/);
el('dashboardEscopo').value='todos';ctx.renderDashboard();assert.equal(el('dashTarefasPendentes').textContent,2);assert.match(el('dashTarefasLista').innerHTML,/Em execução/);assert.match(el('dashTarefasLista').innerHTML,/Outra tarefa/);
// A local completion must immediately affect homepage counts and productivity.
data.tasks[0].phase='Concluído';ctx.renderDashboard();assert.equal(el('dashPrazosHoje').textContent,0);assert.match(el('dashProdTable').innerHTML,/Lourenço/);
// Partner views follow the authenticated actor, not the founder's personal agenda.
state.meuPerfil={perfil:'advogado',nome:'Lucca Blois'};data.user.id='lucca';assert.equal(ctx._dashboardPrazos().length,1);assert.equal(ctx._dashboardPrazos()[0].id,'b');
// No silent fallback to old rows or a false zero while connecting.
data.loaded=false;data.tasks=[];ctx.renderDashboard();assert.equal(el('dashPrazosHoje').textContent,'—');assert.match(el('dashProximosPrazos').innerHTML,/Aguardando/);
ctx.window.NGPrazos.active=false;state.meuPerfil.perfil='socio_fundador';assert.equal(ctx._dashboardPrazos()[0].id,'legacy');
// O nome abreviado pertence à conta autenticada e vale tanto para responsável quanto participante.
state.meuPerfil.nome = 'Lourenço Grieco Neto';
state.user = { email: 'lourenco@ngadvogados.com.br' };
ctx.agendaEventos = [
  { id: 'legado', titulo: 'Evento abreviado', data: '2026-12-07', responsavel: 'Lourenço Grieco', participantes: 'Lourenço Grieco Neto' },
  { id: 'convite', titulo: 'Convite abreviado', data: '2026-12-08', participantes: 'Exemplo; Lourenco Grieco' },
  { id: 'outro', titulo: 'Outro sobrenome', data: '2026-12-08', responsavel: 'Lourenço Grieco Filho' }
];
ctx.renderDashboard();
const semana = () => el('dashAgendaSemana').innerHTML;
assert.equal(semana().split('Evento abreviado').length - 1, 1);
assert.match(semana(), /Convite abreviado/);
assert.doesNotMatch(semana(), /Outro sobrenome/);
state.meuPerfil.nome = 'Lucca Blois';
state.user = { email: 'lucca@ngadvogados.com.br' };
ctx.renderDashboard();
assert.match(semana(), /Nenhum evento/);
el('dashboardEscopo').value = 'todos';
ctx.renderDashboard();
assert.match(semana(), /Evento abreviado/);
console.log('Dashboard integrado: fonte única, baixas, próximos prazos, identidade e indisponibilidade: OK');
