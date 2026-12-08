const test = require('node:test');
const assert = require('node:assert/strict');
const {setup} = require('./helpers/prazos-fixture.cjs');

test('tarefas de intimações seguem o responsável e o período sem aumentar a contagem de prazos', async () => {
  const tarefa = {id:'a', titulo:'Verificar publicação', intimacaoId:'123', responsavel:'Lucca Blois, José Jerônimo Nogueira de Lima', dataLimite:'2026-12-07', status:'Pendente'};
  for (const login of ['lucca', 'jeronimo', 'lourenco']) {
    const painel = await setup(login);
    const {ctx, el, change} = painel;
    const antes = el('#ngp-open').textContent;
    ctx.state = {pastas:[], usuarios:[], prazos:[], tarefas:[tarefa,
      {...tarefa, id:'b', titulo:'Atividade avulsa', intimacaoId:null},
      {...tarefa, id:'c', titulo:'Trabalho futuro', dataLimite:'2026-12-10'},
      {...tarefa, id:'d', titulo:'Atividade concluída', status:'Concluída'}]};
    ctx.window.NGPrazos.refreshNative();
    assert.equal(el('#ngp-tarefas-intimacoes').hidden, login === 'lourenco');
    assert.equal(el('#ngp-open').textContent, antes);
    change('#ngp-lawyer', '');
    const lista = el('#ngp-tarefas-rows').innerHTML;
    assert.match(lista, /Verificar publicação/);
    assert.doesNotMatch(lista, /Atividade avulsa|Trabalho futuro|Atividade concluída/);
    const b = {dataset:{tarefaIntimacao:'a'}};
    let abriu;
    ctx.abrirModalNovaTarefa = id => { abriu = id; };
    await el('ng-prazos-preview').events.click({target:{closest:()=>b}});
    assert.equal(abriu, 'a');
    assert.equal(painel.requests.some(r => r.method === 'POST'), false);
  }
});
