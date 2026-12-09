const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./helpers/prazos-fixture.cjs');

test('arquivo pessoal persiste após recarga, preserva outro ato no mesmo processo e permite restaurar', async () => {
  const marcadores = new Set();
  const abrir = async usuario => {
    const {ctx, el, data, timers, settle} = await setup(usuario);
    ctx.state = {user:{id:usuario}, pastas:[], prazos:[], usuarios:[], tarefas:[]};
    ctx.db.from = tabela => {
      assert.equal(tabela, 'publicacoes_arquivadas_usuario');
      const chave = row => {
        assert.equal(row.usuario_id, usuario);
        assert.equal(row.empresa_id, '12311f74-21af-4a72-9b60-6a06399e7f87');
        return usuario + '/' + row.publicacao_id;
      };
      return {
        select(){return this}, eq(){return this}, order(){return this},
        limit(){return {data:[...marcadores].filter(s=>s.startsWith(usuario+'/')).map(s=>({publicacao_id:s.split('/')[1]}))}},
        upsert(row){marcadores.add(chave(row));return {}},
        delete(){return {match(row){marcadores.delete(chave(row));return {}}}}
      };
    };
    const detail = el('#ngp-detail');
    detail.insertAdjacentHTML = (_,s) => {detail.innerHTML += s};
    detail.querySelector = () => null;
    for (const id of ['ato-a','ato-b']) {
      data.publications.push({id,cnj:'mesmo processo',lawyers:['lourenco','lucca'],published:'2026-12-07',text:id,version:1,active:true,communication_count:1});
      data.deadline_decisions.push({publication_id:id,status:'review',reason:'Conferir'});
    }
    const click = (attrs={}) => el('ng-prazos-preview').events.click({target:{closest:()=>({
      dataset:attrs, id:attrs.id, hasAttribute:key=>key===attrs.attr
    })}});
    await timers[0]();
    await click({attr:'data-review-only'});
    await settle();
    return {el, click, count:()=>el('#ngp-count').textContent};
  };
  const a = await abrir('lourenco');
  assert.equal(a.count(),'2 registros');
  await a.click({open:'ato-a'});
  await a.click({arquivarPublicacao:'ato-a'});
  assert.equal(a.count(),'1 registro');
  assert.match(a.el('#deadline-review').innerHTML,/1 intimação/);
  assert.match(a.el('#ngp-rows').innerHTML,/ato-b/);
  const outro = await abrir('lucca');
  assert.equal(outro.count(),'2 registros');
  const volta = await abrir('lourenco');
  assert.equal(volta.count(),'1 registro');
  await volta.click({id:'ngp-archive-filter'});
  assert.match(volta.el('#ngp-rows').innerHTML,/ato-a/);
  await volta.click({open:'ato-a'});
  await volta.click({arquivarPublicacao:'ato-a'});
  assert.equal(volta.count(),'0 registros');
  await volta.click({id:'ngp-archive-filter'});
  assert.equal(volta.count(),'2 registros');
});
