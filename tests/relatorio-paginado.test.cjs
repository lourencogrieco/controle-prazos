const {test}=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('relatório de andamentos inclui a última página e mantém a fração final do último dia',async()=>{
  const elements=new Map(), bounds=[];
  function el(id) {
    if(!elements.has(id)) elements.set(id,{value:'',checked:false,addEventListener(){},classList:{add(){},remove(){}}});
    return elements.get(id);
  }
  el('relDataFim').value='2026-12-31';
  const dataset=Array.from({length:1251},(_,i)=>({id:i+1,data_hora:'2026-12-31T23:59:59.999',nome:'Movimento '+i,pastas:{numero:'pasta'}}));
  const db={from(){let cursor=0;return {select(){return this},eq(){return this},lt(c,v){bounds.push(v);return this},
    order(){return this},limit(){return this},gt(c,v){cursor=v;return this},then(resolve){resolve({data:dataset.filter(r=>r.id>cursor).slice(0,500)})}}}};
  const ctx={state:{empresaId:'teste',clientes:[]},db,document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>null},
    escHtml:String,escAttr:String,formatDate:String,toast:assert.fail,console};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('js/mappers.js','utf8'),ctx);
  vm.runInContext(fs.readFileSync('js/relatorio.js','utf8'),ctx);
  await ctx.gerarRelatorio();
  assert.deepEqual(bounds,Array(3).fill('2027-01-01T00:00:00'));
  assert.equal(el('relStatAndamentos').textContent,1251);
  assert.equal(el('relTabelaBody').innerHTML.split('<tr>').length-1,1251);
  assert.match(el('relTabelaBody').innerHTML,/Movimento 1250/);
});
test('CSV preserva aspas, ponto e vírgula e números e exporta texto como texto',()=>{
  let anchor;
  const c={document:{createElement(){return anchor={click(){}}}}};
  vm.createContext(c);
  const source=fs.readFileSync('js/core.js','utf8');
  vm.runInContext(source.slice(source.indexOf('function exportarCSV('),source.indexOf('// ── TOUCH KANBAN')),c);
  c.exportarCSV([{a:'"Texto";ficha',b:'=nome',c:-10}],['a','b','c'].map(key=>({key,label:key})),'teste.csv');
  const csv=decodeURIComponent(anchor.href.split(',').slice(1).join(','));
  assert.match(csv,/"""Texto"";ficha";"'=nome";"-10"/);
});
