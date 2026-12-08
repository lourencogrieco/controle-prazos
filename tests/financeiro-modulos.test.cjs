const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup() {
  const elements=new Map(),listeners=[],calls=[];let seq=0;
  const el=id=>{if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},addEventListener(n,fn){listeners.push({id,n,fn});}});return elements.get(id);};
  const state={empresaId:'office',clientes:[],cobrancas:[],contasPagar:[],despesas:[]};
  const ctx={podeAcessar:()=>true,state,document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>null},uid:()=>`id-${++seq}`,formatarInputMoeda:()=>{},escHtml:String,escAttr:String,console,db:{from(){throw new Error('Nenhuma gravação permitida neste teste');}}};
  vm.createContext(ctx);
  const files=fs.existsSync('js/financeiro/parcelas.js')?['js/financeiro/parcelas.js','js/financeiro/cobrancas.js','js/financeiro/contas.js','js/financeiro/despesas-baixas.js','js/financeiro/relatorios.js','js/financeiro.js']:['js/financeiro.js'];
  for(const f of files)vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
  return {ctx,state,listeners,calls};
}
test('vencimentos preservam fim de mês, ano bissexto e recorrência por dias',()=>{
  const {ctx:c}=setup();
  assert.equal(c._vencimentoParcela('2026-01-31','mensal',1),'2026-02-28');
  assert.equal(c._vencimentoParcela('2026-01-31','mensal',2),'2026-03-31');
  assert.equal(c._vencimentoParcela('2024-01-31','mensal',1),'2024-02-29');
  assert.equal(c._vencimentoParcela('2026-12-28','semanal',1),'2027-01-04');
  assert.equal(c._totalParcelas('mensal','500'),120);assert.equal(c._totalParcelas('nenhuma','12'),null);
});
test('parcelas geradas preservam valor, identidade da base e não alteram seu objeto',()=>{
  const {ctx:c}=setup();const base={id:'base',valor:150.25,data_vencimento:'2026-01-31',recorrencia:'mensal',parcela_total:3};const before=JSON.stringify(base);
  const rows=c._parcelasFinanceiras(base);assert.equal(rows.length,3);assert.equal(new Set(rows.map(r=>r.id)).size,3);
  assert.equal(rows[0].id,'base');assert.ok(rows.every(r=>r.grupo_id==='base'&&r.valor===150.25));
  assert.equal(rows[2].data_vencimento,'2026-03-31');assert.equal(JSON.stringify(base),before);
});
test('conciliação não recria parcela existente, paga ou expressamente excluída',()=>{
  const {ctx:c}=setup();const base={id:'base',vencimento:'2026-01-31',parcelaNum:1,parcelaTotal:4,recorrencia:'mensal',valor:100,clienteNome:'Cliente de exemplo',descricao:'Honorários',parcelasExcluidas:[3]};
  const paid={...base,id:'paid',grupoId:'base',parcelaNum:2,vencimento:'2026-02-28',status:'pago'};
  const before=JSON.stringify([base,paid]);const missing=c._parcelasAusentes([base,paid],base);
  assert.equal(missing.length,1);assert.equal(missing[0].num,4);assert.equal(missing[0].vencimento,'2026-04-30');
  assert.equal(JSON.stringify([base,paid]),before);
});
test('carregamento não grava e a entrada do financeiro mantém um único disparo de conciliação',()=>{
  const {ctx:c,listeners}=setup(),calls=[];
  c.sincronizarParcelasFinanceirasExistentes=()=>calls.push('sync');c.renderFinVisaoGeral=()=>calls.push('overview');
  c.renderFinanceiro();assert.deepEqual(calls,['sync','overview']);
  assert.equal(listeners.filter(x=>x.id==='formDarBaixa'&&x.n==='submit').length,1);
  assert.equal(listeners.filter(x=>x.id==='formCobranca'&&x.n==='submit').length,1);
});
