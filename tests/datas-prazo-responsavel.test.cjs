const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/prazos-fixture.cjs');

test('as duas datas ficam editáveis apenas no detalhe atribuído ao Lucca', async () => {
  const s = await setup('lucca');
  s.data.user.perfil = 'advogado';
  await s.timers[0]();
  await s.settle();
  const area = s.el('#ngp-detail');
  const fields = [{readOnly:false},{readOnly:false}];
  area.querySelectorAll = selector => {
    assert.match(selector, /name=due/);
    assert.match(selector, /name=final_due/);
    return fields;
  };
  for (const [id, bloqueado] of [['own',false],['other',true]]) {
    assert.equal(s.ctx.window.NGPrazos.open(id),true);
    await s.settle();
    assert.match(area.innerHTML, /id="task-form"/);
    assert.ok(fields.every(f => f.readOnly === bloqueado));
  }
});

test('cadastro nativo verifica o responsável completo e mantém o financeiro bloqueado', () => {
  const state = {meuPerfil:{nome:'Lucca Blois',perfil:'advogado',acesso_cadastros:true},
    empresaId:'12311f74-21af-4a72-9b60-6a06399e7f87', user:{email:'lucca@ngadvogados.com.br'}};
  const auth = fs.readFileSync('js/auth.js','utf8');
  const ctx = vm.createContext({state});
  vm.runInContext(auth.slice(auth.indexOf('const PERMISSOES'),auth.indexOf('function aplicarPermissoes')),ctx);
  for (const responsavel of ['Lucca Blois','Outro;Lucca Blois Rodrigues Ventura','Outro, Lucca Blois']) {
    assert.equal(ctx.podeEditarDatasDoPrazo({responsavel}),true);
  }
  assert.equal(ctx.podeEditarDatasDoPrazo({responsavel:'Lucca Blois Junior'}),false);
  assert.equal(ctx.podeAcessar('financeiro'),false);
});
