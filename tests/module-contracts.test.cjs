const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync('index.html','utf8');
const sources = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)].map(m=>m[1]);
const local = sources.filter(s=>!/^https?:\/\//.test(s)).map(s=>s.split('?')[0]);
function ids(markup) { return [...markup.replace(/<!--[\s\S]*?-->/g,'').matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map(m=>m[1]); }

test('todos os scripts locais existem, carregam uma vez e compartilham um contexto válido',()=>{
  assert.equal(new Set(local).size,local.length);
  for (const f of local) assert.ok(fs.existsSync(f),'Arquivo ausente: '+f);
  assert.equal(local.at(-1),'js/bootstrap.js');
  new vm.Script(local.map(f=>fs.readFileSync(f,'utf8')).join('\n;\n'),{filename:'frontend-in-load-order.js'});
});

test('dependências dos módulos separados vêm antes dos consumidores e da inicialização',()=>{
  const pairs=[['js/produtividade.js','js/dashboard.js'],['js/produtividade.js','js/ng-prazos.js'],['js/core.js','js/auth.js'],['js/core.js','js/mappers.js'],['js/grau-processual.js','js/intimacoes.js'],['js/grau-processual.js','js/andamentos.js'],['js/andamentos.js','js/andamentos/datajud.js'],['js/andamentos/datajud.js','js/bootstrap.js'],['js/ng-prazos/template.js','js/ng-prazos.js'],['js/ng-prazos.js','js/bootstrap.js']];
  for(const [provider,consumer] of pairs) {
    assert.ok(local.includes(provider),provider+' não incluído no HTML');
    assert.ok(local.indexOf(provider)<local.indexOf(consumer),provider+' precisa carregar antes de '+consumer);
  }
  assert.ok(local.indexOf('js/pastas/lista.js') < local.indexOf('js/pastas.js'));
  assert.deepEqual(local.filter(f=>/async function renderPastaList\(/.test(fs.readFileSync(f,'utf8'))),['js/pastas/lista.js']);
  for(const group of ['configuracoes','financeiro']) {
    const modules=local.filter(f=>f.startsWith('js/'+group+'/'));
    assert.ok(modules.length>0);
    for(const module of modules)assert.ok(local.indexOf(module)<local.indexOf('js/bootstrap.js'));
  }
  assert.ok(local.indexOf('js/configuracoes/tema.js')<local.indexOf('js/configuracoes.js'));
  assert.ok(local.indexOf('js/financeiro/parcelas.js')<local.indexOf('js/financeiro.js'));
  assert.ok(local.includes('js/ng-prazos/filtros.js'));
  assert.ok(local.indexOf('js/ng-prazos/filtros.js')<local.indexOf('js/ng-prazos.js'));
  const publicSync = local.filter(f=>/async function sincronizarAndamentos\(/.test(fs.readFileSync(f,'utf8')));
  assert.deepEqual(publicSync,['js/andamentos/datajud.js']);
});

test('estrutura de prazos mantém IDs únicos e os elementos usados pelo controlador',()=>{
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync('js/ng-prazos/template.js','utf8'),context);
  const markup=context.templatePrazosEscritorio();
  const shellIds=ids(html), templateIds=ids(markup);
  assert.equal(new Set(shellIds).size,shellIds.length,'IDs repetidos na página');
  assert.equal(new Set(templateIds).size,templateIds.length,'IDs repetidos na estrutura de prazos');
  assert.deepEqual(templateIds.filter(id=>shellIds.includes(id)),[],'Estrutura de prazos colide com outro módulo');
  const controller=fs.readFileSync('js/ng-prazos.js','utf8');
  const provided=new Set([...templateIds,...ids(controller)]);
  const required=[...controller.matchAll(/\$\(['"]#([\w-]+)/g)].map(m=>m[1]);
  assert.deepEqual([...new Set(required)].filter(id=>!provided.has(id)),[],'Controlador usa um elemento sem estrutura correspondente');
  for(const asset of [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m=>m[1]).filter(s=>s.endsWith('.css')||/\.css\?/.test(s))) {
    if(!/^https?:/.test(asset))assert.ok(fs.existsSync(path.resolve(asset.split('?')[0])),asset+' ausente');
  }
});
