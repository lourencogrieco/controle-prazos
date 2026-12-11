const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(relogio = Date) {
  const elements=new Map(),exports=[],arquivos=[];
  const el=id=>{if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',events:{},addEventListener(k,fn){this.events[k]=fn;}});return elements.get(id);};
  const task=(id,responsavel,status='Pendente')=>({id,responsavel,status,titulo:'Tarefa '+id,descricao:'Documento de exemplo',tipo:'Outro',prioridade:'Normal',dataLimite:null});
  const state={empresaId:'office',user:{id:'auth-one'},meuPerfil:{id:'member-one',nome:'Pessoa Um',perfil:'socio_fundador'},usuarios:[{id:'member-one',nome:'Pessoa Um'},{id:'member-two',nome:'Pessoa Dois'}],pastas:[],tarefas:[
    task('own','Pessoa Um'),task('shared',' PÉSsoa    Um ; Pessoa Dois ','Em andamento'),task('other','Pessoa Dois','Concluída'),task('unassigned','','Em andamento')
  ]};
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const ctx={state,document:{getElementById:el,querySelector:()=>null},escAttr:esc,escHtml:esc,avatarGroup:esc,podeEditarRegistro:()=>false,podeExcluirRegistro:()=>false,formatDate:String,registerTouchKanban(){},exportarCSV(rows,campos,nome){exports.push(rows);arquivos.push(nome);},db:{from(){throw Error('Filtros não podem gravar dados');}},Date:relogio};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync('js/tarefas.js','utf8'),ctx);
  const ids=()=>Array.from(ctx.tarefasFiltradas(),t=>t.id);
  const change=value=>{el('filtroTarefasResponsavel').value=value;el('filtroTarefasResponsavel').events.change();};
  return {ctx,state,el,ids,change,exports,arquivos};
}

test('abre nas próprias tarefas mesmo para fundador e inclui corresponsabilidade sem duplicar',()=>{
  const s=setup(),before=JSON.stringify(s.state.tarefas);s.ctx.renderTarefasAba();
  assert.equal(s.el('filtroTarefasResponsavel').value,'meu');assert.deepEqual(s.ids(),['own','shared']);
  assert.equal(s.el('countTarefasPendentes').textContent,1);assert.equal(s.el('countTarefasAndamento').textContent,1);assert.equal(s.el('countTarefasConcluidas').textContent,0);
  assert.equal(JSON.stringify(s.state.tarefas),before);
});

test('todas, usuário específico e sem responsável compartilham contadores e exportação',()=>{
  const s=setup();s.ctx.renderTarefasAba();s.change('');assert.deepEqual(s.ids(),['own','shared','other','unassigned']);
  s.change('pessoa:pessoa dois');assert.deepEqual(s.ids(),['shared','other']);
  assert.equal(s.el('countTarefasAndamento').textContent,1);assert.equal(s.el('countTarefasConcluidas').textContent,1);
  s.ctx.exportarTarefasCSV();assert.deepEqual(Array.from(s.exports[0],r=>r.titulo),['Tarefa shared','Tarefa other']);
  s.change('sem-responsavel');assert.deepEqual(s.ids(),['unassigned']);
});

test('filtro combina com busca, tipo e situação e preserva seleção ao recarregar',()=>{
  const s=setup();s.ctx.renderTarefasAba();s.change('');s.el('buscaTarefas').value='shared';s.el('filtroTarefasTipo').value='Outro';s.el('filtroTarefasStatus').value='Em andamento';
  s.ctx.renderTarefasAba();assert.equal(s.el('filtroTarefasResponsavel').value,'');assert.deepEqual(s.ids(),['shared']);
  s.el('filtroTarefasStatus').value='Concluída';s.ctx.renderTarefasAba();assert.equal(s.ids().length,0);
});

test('nova sessão reinicia em minhas tarefas e compara nomes inteiros, sem depender do papel',()=>{
  const s=setup();s.ctx.renderTarefasAba();s.change('');
  s.state.user.id='auth-two';s.state.meuPerfil={id:'member-two',nome:'Pessoa Dois',perfil:'advogado'};s.ctx.renderTarefasAba();
  assert.equal(s.el('filtroTarefasResponsavel').value,'meu');assert.deepEqual(s.ids(),['shared','other']);
  s.state.meuPerfil.nome='Pessoa';s.ctx.renderTarefasAba();assert.equal(s.ids().length,0);
  s.state.meuPerfil=null;s.ctx.renderTarefasAba();assert.equal(s.ids().length,0);
});

test('opções incluem responsáveis antigos e escapam rótulos sem alterar cadastros',()=>{
  const s=setup();s.state.tarefas.push({...s.state.tarefas[0],id:'old',responsavel:'<Nome antigo>'});
  s.ctx.renderTarefasAba();assert.match(s.el('filtroTarefasResponsavel').innerHTML,/&lt;Nome antigo&gt;/);
  assert.equal((s.el('filtroTarefasResponsavel').innerHTML.match(/value="pessoa:pessoa um"/g)||[]).length,1);
});

test('atalho de tarefas em aberto exclui concluídas e respeita o escopo do painel',()=>{
  const s=setup();
  s.ctx.navegarPara=(view, contexto)=>{assert.equal(view,"atividades");assert.equal(contexto.aba,"tarefas");contexto.renderizar();};
  vm.runInContext(fs.readFileSync('js/dashboard.js','utf8'),s.ctx);
  s.ctx._dashboardMostrarTodos=()=>true;
  s.ctx.navegarParaTarefasDoPainel();
  assert.deepEqual(s.ids(),['own','shared','unassigned']);
  s.ctx.navegarParaTarefasDoPainel(true);
  assert.deepEqual(s.ids(),['unassigned']);
});


test('exportação usa a data do escritório quando já virou o dia em UTC', () => {
  for (const [instante, dia] of [
    ['2026-12-05T02:45:00Z', '2026-12-04'],
    ['2026-12-05T03:01:00Z', '2026-12-05'],
  ]) {
    class Relogio extends Date {
      constructor() { super(instante); }
    }
    const s = setup(Relogio);
    s.ctx.exportarTarefasCSV();
    assert.deepEqual(s.arquivos, [`tarefas_${dia}.csv`]);
  }
});
