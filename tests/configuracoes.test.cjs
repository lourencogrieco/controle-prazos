const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup() {
  const elements=new Map(),writes=[];
  const el=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',style:{},events:{},classList:{add(){},remove(){}},addEventListener(n,fn){this.events[n]=fn;},querySelectorAll(){return [];}});return elements.get(id);};
  const state={empresaId:'office',clientes:[],pastas:[],modelosDocumentos:[],areas:[],tiposPasta:[]};
  const ctx={state,document:{getElementById:el,querySelectorAll:()=>[],documentElement:{style:{setProperty(){}}}},localStorage:{getItem(){return null;},setItem(...v){writes.push(v);}},escHtml:s=>String(s??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),escAttr:String,console};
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
