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

test('séries com características iguais preservam a identidade nas duas tabelas', () => {
  const {ctx:c,state}=setup();
  const base={id:'a',grupoId:'a',vencimento:'2026-01-31',parcelaNum:1,parcelaTotal:2,recorrencia:'mensal',descricao:'igual',valor:40};
  const outra={...base,id:'b',grupoId:'b'};
  const segunda={...outra,id:'b2',parcelaNum:2,vencimento:'2026-02-28'};
  const lista=[base,outra,segunda];
  state.cobrancas=lista;
  state.contasPagar=lista;
  assert.deepEqual([...c._idsCobrancasDaSerie(base)],['a']);
  assert.deepEqual([...c._idsContasDaSerie(base)],['a']);
  assert.equal(c._parcelasAusentes(lista,base).length,1);
  assert.equal(c._baseDaParcelaFinanceira([base],{...segunda,vencimento:'2026-03-31',parcelaNum:3},()=>true),null);
});

test('dois navegadores conciliando a mesma parcela obtêm uma única inclusão', async () => {
  const {ctx:c}=setup();
  c.crypto=require('node:crypto').webcrypto;
  c.TextEncoder=TextEncoder;
  c._stateUpsert=(lista,item)=>lista.push(item);
  const persistidos=new Map();
  c.db={from:()=>({upsert:(rows,opcoes)=>({select:async()=>{
    assert.equal(opcoes.ignoreDuplicates,true);
    const data=rows.filter(row=>!persistidos.has(row.id));
    data.forEach(row=>persistidos.set(row.id,row));
    return {data};
  }})})};
  const base={id:'serie',grupoId:'serie',vencimento:'2026-01-31',parcelaNum:1,parcelaTotal:2,recorrencia:'mensal',valor:50};
  const completar=()=>c._completarParcelasTabela('cobrancas',[{...base}],row=>({id:row.id,parcelaNum:row.parcela_num}),c._rowCobrancaParcela);
  const resultados=await Promise.all([completar(),completar()]);
  assert.equal(resultados.reduce((a,b)=>a+b,0),1);
  assert.equal(persistidos.size,1);
});

test('PDF financeiro preserva nomes literais e informa quando a impressão é bloqueada',()=>{
  const {ctx:c,state}=setup();
  state.meuPerfil={empresa_nome:'Firma & Oficina'};
  state.despesas=[{descricao:'Texto <exemplo>',status:'pendente',valor:10}];
  c.document.getElementById('relFinTipo').value='despesas';
  c.formatCurrency=String;
  c.escHtml=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let html,alerta;
  c.window={open:()=>({document:{write:text=>{html=text},close(){}}})};
  c.relFinExportarPDF();
  assert.match(html,/Texto &lt;exemplo&gt;/);
  assert.match(html,/Firma &amp; Oficina/);
  c.toast=msg=>{alerta=msg};
  c.window.open=()=>null;
  c.relFinExportarPDF();
  assert.match(alerta,/impressão/);
});

test('panorama por ano de vencimento separa receitas, despesas e saldos e preserva o mês atual', () => {
  const {ctx, state} = setup();
  const hoje = ctx._isoLocal(new Date());
  const ano = Number(hoje.slice(0, 4));
  const el = id => ctx.document.getElementById(id);
  ctx.daysUntil = () => 0;
  state.cobrancas = [
    {vencimento: hoje, valor: 70, status: 'pendente'},
    {vencimento: (ano + 1) + '-12-30', valor: 100, status: 'pendente'},
    {vencimento: (ano + 1) + '-12-31', valor: 50, valorPago: 45, status: 'pago'},
  ];
  state.contasPagar = [
    {vencimento: (ano + 1) + '-12-10', valor: 25, status: 'pendente'},
    {vencimento: (ano - 1) + '-03-10', valor: 80, status: 'pago'},
  ];
  ctx.formatCurrency = String;
  ctx.renderFinVisaoGeral();
  assert.equal(el('finAnoVisaoGeral').value, String(ano));
  assert.equal(el('finEqReceber').textContent, '70');
  el('finAnoVisaoGeral').value = String(ano + 1);
  ctx.renderFinVisaoGeral();
  assert.equal(el('finEqReceber').textContent, '145');
  assert.equal(el('finEqPagar').textContent, '25');
  assert.equal(el('finEqResultado').textContent, '120');
  assert.equal(el('finConsolidadoReceber').textContent, '100');
  assert.equal(el('finMesValorBruto').textContent, '70');
  el('finAnoVisaoGeral').value = String(ano - 1);
  ctx.renderFinVisaoGeral();
  assert.equal(el('finEqReceber').textContent, '0');
  assert.equal(el('finEqResultado').textContent, '-80');
});

test('conta e fundo partem do corte e atravessam dezembro sem repetir posição ou resgate',()=>{
  const {ctx:c,state}=setup();
  const pos={empresa_id:'office',corrente:10000,fundo:20000,corte:'2025-12-15',fora:{fundo:'posição histórica'},aportes:[],come_cotas:[],diferenca:0,abertura:0};
  state.posicaoFinanceira=pos;
  const entradas=[
    {id:'recebido',status:'pago',vencimento:'2025-12-20',dataPagamento:pos.corte,valor:30},
    {id:'aberto',status:'pendente',vencimento:'2025-12-30',valor:50},
    {id:'fundo',status:'pago',vencimento:'2025-12-28',valor:100},
    {id:'pago',status:'pago',dataPagamento:'2026-01-03',vencimento:'2025-12-18',valor:55,valorPago:45.21}
  ];
  const saidas=[{id:'a',status:'pendente',vencimento:'2026-01-30',valor:25.21},
    {id:'b',status:'pendente',vencimento:'2026-02-28',valor:80},
    {id:'c',status:'pendente',vencimento:'2027-02-28',valor:500}];
  assert.equal(c._noFluxoFinanceiro(entradas[2]),false);
  const atual=c._fluxoDeCaixa(pos,'2025',entradas,saidas);
  assert.equal(atual.saldo,35000);
  assert.equal(atual.meses[10].saldo,null);
  assert.equal(atual.meses[11].entradas,8000);
  const ano=c._fluxoDeCaixa(pos,'2026',entradas,saidas);
  assert.equal(ano.meses[0].saldo,37000);
  assert.equal(ano.meses[1].acumulado,10521);
  assert.equal(ano.saldo,29000);
  state.cobrancas=entradas;state.contasPagar=saidas;
  c._renderPosicaoFinanceira('2026');
  assert.match(c.document.getElementById('finPosicao').textContent,/incompleta/);
  state.origemParcelasConfirmada='office';
  c._renderPosicaoFinanceira('2026');
  assert.match(c.document.getElementById('finPosicao').innerHTML,/290,00/);
  state.empresaId='other';
  assert.equal(c._posicaoFinanceira(),null);
  state.empresaId='office';c.podeAcessar=()=>false;
  assert.equal(c._posicaoFinanceira(),null);
});

test('abas financeiras abrem no mês local e preservam o filtro durante atualizações',()=>{
  const {ctx:c,state}=setup();
  c.window={};c.formatDate=String;
  c.Date=class extends Date { constructor(){super(2030,11,31,23,55);} };
  const el=c.document.getElementById;
  const items=[{id:'a',vencimento:'2030-12-01',status:'pendente',valor:50},
    {id:'b',vencimento:'2030-12-31',status:'pago',valor:100,valorPago:90},
    {id:'c',vencimento:'2031-01-01',status:'pendente',valor:35}];
  state.cobrancas=items;state.contasPagar=items;
  for(const [tab,prefix,render] of [['cobrancas','Cob',c.renderFinCobrancas],['contaspagar','Cont',c.renderFinContasPagar]]){
    const mes=el('filtroFin'+prefix+'Mes');
    c.finMudarAba(tab);
    assert.equal(mes.value,'2030-12');
    assert.equal(el('fin'+prefix+'Pendente').textContent,c.formatCurrency(50));
    assert.equal(el('fin'+prefix+'Pago').textContent,c.formatCurrency(90));
    mes.value='2031-01';render();
    assert.equal(el('fin'+prefix+'Pendente').textContent,c.formatCurrency(35));
    c.finMudarAba(tab,null);assert.equal(mes.value,'2031-01');
    c.finMudarAba(tab,'');render();
    assert.equal(el('fin'+prefix+'Pendente').textContent,c.formatCurrency(85));
    c.finMudarAba(tab);assert.equal(mes.value,'2030-12');
  }
});
