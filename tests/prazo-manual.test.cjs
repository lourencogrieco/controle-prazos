const test=require('node:test');
const assert=require('node:assert/strict');
const {setup}=require('./helpers/prazos-fixture.cjs');

test('Lucca seleciona pasta ativa e salva sem observação, com recibo e data visível',async()=>{
  const s=await setup('lucca',{allowUpdates:true,onWrite:()=>({ok:true,json:async()=>({id:'novo',sync:'synced'})})});
  s.ctx.state={usuarios:[],prazos:[],pastas:[
    {id:'p1',cliente:'Vânia Teste',numero:'P1',status:'ativo'},
    {id:'p2',cliente:'Vânia Teste',numero:'P2',status:'arquivado'}]};
  const events=s.el('ng-prazos-preview').events;
  await events.click({target:{closest:()=>({id:'add-task',dataset:{},hasAttribute:()=>false})}});
  assert.match(s.el('#ngp-detail').innerHTML,/Observações \(opcional\)<textarea name="reason" maxlength="1000">/);
  const select={innerHTML:'',parentElement:{}};
  const form={elements:{client:{value:'vania'},folder_id:select}};
  events.input({target:{matches:()=>true,closest:()=>true,form}});
  assert.match(select.innerHTML,/p1/);
  assert.doesNotMatch(select.innerHTML,/p2/);
  const fields={folder_id:'p1',client:'Vânia Teste',title:'Teste',lawyer:'lucca',due:'2026-12-15',reason:''};
  await events.submit({target:{id:'manual-task-form',action:'',fields,dataset:{},querySelector:()=>({})},preventDefault(){}});
  const written=s.requests.filter(x=>x.method==='POST');
  assert.equal(written.length,1);
  assert.equal(written[0].body.folder_id,'p1');
  assert.equal(s.el('#ngp-day').value,fields.due);
  assert.equal(s.el('#ngp-week').value,'dia');
  assert.equal(s.el('#ngp-lawyer').value,'meu');
});
