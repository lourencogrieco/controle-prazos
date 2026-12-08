const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function agenda(opcao = {}) {
  const original = {id:'evt',data:'2026-12-09',titulo:'Revisão',hora:'11:30',responsavel:'A',participantes:'B'};
  const eventos = [{...original}], pedidos = [], avisos = [];
  const ctx = {
    state:{empresaId:'empresa'}, agendaEventos:eventos, data:original.data, diaExpandidoAgenda:original.data,
    db:{from(table) {
      assert.equal(table,'agenda_eventos');
      const p = {filtros:{}};
      pedidos.push(p);
      return {
        update(values){p.update=JSON.parse(JSON.stringify(values));return this},
        select(){return this},eq(k,v){p.filtros[k]=v;return this},is(k,v){p.filtros[k]=v;return this},
        async maybeSingle(){
          if (opcao.erro) return {error:new Error('falha simulada')};
          if (opcao.conflito) return {data:p.update?null:{...original,data:'2026-12-15'}};
          return {data:{...original,...p.update}};
        },
      };
    }},
    document:{getElementById(){return {addEventListener(){}}}},
    renderDashboard(){},renderCalendario(){},formatDate:s=>s,toast:s=>avisos.push(s),
    _stateUpsert(lista,event){lista[0]=event},_stateRemove(){throw Error('inesperado')},
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('js/agenda/reagendar.js','utf8'),ctx);
  return {ctx,eventos,pedidos,avisos,origem:{id:original.id,data:original.data,empresaId:'empresa'},original};
}
test('movimento grava só a data no registro original e dois drops simultâneos fazem uma gravação', async()=>{
  const {ctx,eventos,pedidos,origem,original}=agenda();
  await Promise.all([ctx.reagendarCompromisso(origem,'2027-01-01'),ctx.reagendarCompromisso(origem,'2027-01-01')]);
  assert.equal(pedidos.length,1);
  assert.deepEqual(pedidos[0],{update:{data:'2027-01-01'},filtros:{empresa_id:'empresa',id:'evt',data:'2026-12-09',outlook_deleted_at:null}});
  assert.deepEqual(eventos,[{...original,data:'2027-01-01'}]);
});
test('dia original não grava, conflito mostra a data do servidor e erro mantém o compromisso',async()=>{
  const normal=agenda();await normal.ctx.reagendarCompromisso(normal.origem,normal.origem.data);assert.equal(normal.pedidos.length,0);
  const conflito=agenda({conflito:true});await conflito.ctx.reagendarCompromisso(conflito.origem,'2026-12-10');assert.equal(conflito.eventos[0].data,'2026-12-15');
  assert.equal(conflito.pedidos.filter(x=>x.update).length,1);
  const erro=agenda({erro:true});await erro.ctx.reagendarCompromisso(erro.origem,'2026-12-10');assert.deepEqual(erro.eventos,[erro.original]);assert.match(erro.avisos[0],/confirmar/);
});
