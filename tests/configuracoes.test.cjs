const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(reply) {
  const elements=new Map(),writes=[];
  const el=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',style:{},events:{},classList:{add(){},remove(){}},addEventListener(n,fn){this.events[n]=fn;},querySelectorAll(){return [];}});return elements.get(id);};
  const state={empresaId:'office',clientes:[],pastas:[],modelosDocumentos:[],areas:[],tiposPasta:[]};
  const ctx={state,document:{getElementById:el,querySelectorAll:()=>[],documentElement:{style:{setProperty(){}}}},localStorage:{getItem(){return null;},setItem(...v){writes.push(v);}},escHtml:s=>String(s??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),escAttr:String,console};
  ctx.postgrestIlikeTerm=v=>String(v||'').trim();ctx.dbParaCliente=r=>({...r});
  ctx._stateUpsert=(array,r)=>{const i=array.findIndex(x=>x.id===r.id);if(i<0)array.push(r);else array[i]=r;};
  if(reply)ctx.db={from(table){assert.equal(table,'clientes_lhub');const q={select(){return q;},eq(){return q;},order(){return q;},or(){return q;},range(){return reply();}};return q;}};
  vm.createContext(ctx);
  const files=fs.existsSync('js/configuracoes/modelos.js')?['js/configuracoes/cadastros.js','js/configuracoes/clientes.js','js/configuracoes/tema.js','js/configuracoes.js','js/configuracoes/modelos.js']:['js/configuracoes.js'];
  for(const f of files)vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
  return {ctx,state,el,writes};
}
test('modelos preservam variáveis, conteúdo, espaçamento e preenchimento manual',()=>{
  const {ctx,state}=setup();const cliente={nome:'Cliente de exemplo',cidade:'Cidade de exemplo',estado:'SP',rua:'Rua de exemplo',numero:'10'};
  const pasta={numero:'10/2026-1',processo:'1234567-00.2026.8.26.0001',valorCausa:'R$ 1.000,00'};
  const modelo='{{ cliente.nome }}\n\nProcesso: {{pasta.processo}}\nCampo: {{manual}}\n{{cliente.nome}}';
  const before=JSON.stringify([cliente,pasta,state]);
  assert.equal(ctx.preencherModelo(modelo,ctx.modeloContexto(cliente,pasta,{manual:'Texto informado'})),`Cliente de exemplo\n\nProcesso: ${pasta.processo}\nCampo: Texto informado\nCliente de exemplo`);
  assert.equal(JSON.stringify([cliente,pasta,state]),before);
  assert.equal(Array.from(ctx.extrairVariaveisModelo(modelo)).join('|'),'cliente.nome|pasta.processo|manual');
  assert.equal(ctx.modeloContexto(cliente,pasta)['cliente.endereco'],'Rua de exemplo, 10, Cidade de exemplo, SP');
});
test('lista de modelos escapa dados e mantém as três ações sem executar gravação',()=>{
  const {ctx,state,el,writes}=setup();state.modelosDocumentos=[{id:'model',nome:'<externo>',categoria:'Contrato',descricao:'Descrição',conteudo:'original'}];
  ctx.renderModelosDocumentos();assert.match(el('tbodyModelosDocumentos').innerHTML,/&lt;externo&gt;/);
  for(const action of ['abrirModalGerarDocumento','abrirModalModeloDocumento','excluirModeloDocumento'])assert.ok(el('tbodyModelosDocumentos').innerHTML.includes(action));
  assert.equal(state.modelosDocumentos[0].conteudo,'original');assert.equal(writes.length,0);
});
test('tema mantém normalização e isolamento do armazenamento por empresa',()=>{
  const {ctx,state}=setup();assert.equal(ctx.normalizarHex('#a1b2c3','#000000'),'#a1b2c3');
  assert.equal(ctx.normalizarHex('valor inválido','#112233'),'#112233');
  const key=ctx.temaStorageKey();state.empresaId='other-office';assert.notEqual(ctx.temaStorageKey(),key);
});

test('lista de clientes preserva resposta recente quando pesquisas retornam fora de ordem',async()=>{
  const pending=[];const {ctx,state,el}=setup(()=>new Promise(resolve=>pending.push(resolve)));
  const old=ctx.renderListaClientes(),recent=ctx.renderListaClientes();
  pending[1]({data:[{id:'same',nome:'Nome atualizado'}],count:1});await recent;
  pending[0]({data:[{id:'same',nome:'Nome antigo'}],count:1});await old;
  assert.match(el('listaClientes').innerHTML,/Nome atualizado/);assert.equal(state.clientes[0].nome,'Nome atualizado');
});
test('lista de clientes descarta resultado de empresa anterior sem gravar ou alterar cadastros',async()=>{
  let finish;const {ctx,state}=setup(()=>new Promise(resolve=>finish=resolve));
  const loading=ctx.renderListaClientes();state.empresaId='other-office';
  finish({data:[{id:'old',nome:'Cliente de exemplo'}],count:1});await loading;
  assert.equal(state.clientes.length,0);
});
