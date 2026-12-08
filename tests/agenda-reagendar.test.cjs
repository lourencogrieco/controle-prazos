const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function agenda(opcao = {}) {
  const original = {id:'evt',data:'2026-12-09',titulo:'Revisão',hora:'11:30',responsavel:'A',participantes:'B'};
  const eventos = [{...original}], pedidos = [], avisos = [];
  const ctx = {
    state:{empresaId:'empresa'}, agendaEventos:eventos, data:original.data, expansaoDaAgenda:()=>new Set(opcao.aberto?[original.data]:[]),
    async outlookAgendaRequest(action,args) {
      assert.equal(action,'confirm_move'); assert.equal(args.agenda_id,original.id);assert.equal(args.pedido,'move');
      if (opcao.indisponivel) throw Error('offline');
      return {confirmed:opcao.confirmados};
    },
    db:{async rpc(name,args) {
      assert.equal(name,'agenda_reagendar');pedidos.push({rpc:JSON.parse(JSON.stringify(args))});
      if(opcao.erro)return {error:new Error('falha simulada')};
      return {data:{evento:opcao.conflito?null:{...original,data:args.p_destino},pedido:'move',vinculos:opcao.vinculos||0}};
    },from(table) {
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
  assert.deepEqual(pedidos[0],{rpc:{p_empresa:'empresa',p_agenda:'evt',p_origem:original.data,p_destino:'2027-01-01'}});
  assert.deepEqual(eventos,[{...original,data:'2027-01-01'}]);
});
test('dia original não grava, conflito mostra a data do servidor e erro mantém o compromisso',async()=>{
  const normal=agenda();await normal.ctx.reagendarCompromisso(normal.origem,normal.origem.data);assert.equal(normal.pedidos.length,0);
  const conflito=agenda({conflito:true});await conflito.ctx.reagendarCompromisso(conflito.origem,'2026-12-10');assert.equal(conflito.eventos[0].data,'2026-12-15');
  assert.equal(conflito.pedidos.filter(x=>x.rpc).length,1);
  const erro=agenda({erro:true});await erro.ctx.reagendarCompromisso(erro.origem,'2026-12-10');assert.deepEqual(erro.eventos,[erro.original]);assert.match(erro.avisos[0],/confirmar/);
});

test('só confirma Outlook quando todos os vínculos receberam a data', async()=>{
  for(const [opcoes,esperado] of [[{vinculos:2,confirmados:2},/e no Outlook/],[{vinculos:2,confirmados:1},/pendente/],[{vinculos:1,indisponivel:true},/pendente/]]) {
    const f=agenda(opcoes);await f.ctx.reagendarCompromisso(f.origem,'2027-01-01');
    assert.equal(f.eventos[0].data,'2027-01-01');assert.match(f.avisos.at(-1),esperado);
  }
});

test('arrastar de um dia expandido mantém o dia e o mês em exibição',async()=>{
  const f=agenda({aberto:true});
  Object.assign(f.ctx,{calAno:2026,calMes:11,calDataSelecionada:f.origem.data});
  await f.ctx.reagendarCompromisso(f.origem,'2027-01-01');
  assert.equal(f.ctx.calDataSelecionada,f.origem.data);
  assert.equal(f.ctx.calAno,2026);assert.equal(f.ctx.calMes,11);
  assert.equal(f.eventos[0].data,'2027-01-01');
});
