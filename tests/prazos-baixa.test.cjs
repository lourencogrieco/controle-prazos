const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/prazos-fixture.cjs');
async function openCompletion(s) {
  assert.equal(s.ctx.window.NGPrazos.open('own'),true);await s.settle();
  await s.el('ng-prazos-preview').events.click({target:{closest:()=>({disabled:false,id:'',dataset:{},hasAttribute:n=>n==='data-complete'})}});
}
function form(reason='Atividade concluída') {
  const button={disabled:false};
  return {id:'completion-form',action:'',fields:{reason},dataset:{},querySelector:()=>button,button};
}
const submit=(s,f)=>s.el('ng-prazos-preview').events.submit({target:f,preventDefault(){}});

test('baixa apresenta só motivo e confirmar, sem campos de processo, protocolo ou advogado',async()=>{
  const s=await setup();await openCompletion(s);
  const html=s.el('#completion').innerHTML;
  assert.match(html,/name="reason" required minlength="3"/);
  assert.match(html,/Confirmar baixa/);
  assert.equal((html.match(/<(?:input|textarea|select)\b/g)||[]).length,1);
  assert.doesNotMatch(html,/name="(?:evidence|cnj|filed_by|filed_on|filing_evidence|filing_confirmed)"/);
  assert.equal(s.requests.filter(r=>r.method==='POST').length,0);
});

test('confirmar envia motivo, identidade, versão e confirmação compatível sem registrar protocolo',async()=>{
  const s=await setup('lourenco',{allowUpdates:true});await openCompletion(s);
  const f=form('Manifestação finalizada');await submit(s,f);
  const writes=s.requests.filter(r=>r.method==='POST');assert.equal(writes.length,1);
  assert.equal(new URL(writes[0].url,'https://fixture.test').searchParams.get('path'),'tasks/update');
  const payload=writes[0].body;
  assert.equal(payload.id,'own');assert.equal(payload.version,1);assert.equal(payload.action,'complete');
  assert.equal(payload.reason,'Manifestação finalizada');assert.match(payload.evidence,/Cumprimento confirmado pelo usuário/);
  assert.equal(payload.filing_confirmed,false);assert.ok(payload.request_id);
  for(const key of ['cnj','filed_by','filed_on','filing_evidence'])assert.equal(key in payload,false);
  assert.match(s.el('#feedback').textContent,/Aguardando confirmação do Claudinho/);
  assert.equal(JSON.stringify(s.data),s.before,'A interface não deve alterar dados para presumir a baixa');
});

test('resultado incerto preserva a mesma chave no reenvio, sem anunciar sucesso',async()=>{
  const s=await setup('lourenco',{allowUpdates:true,onWrite:()=>({ok:false,status:503,json:async()=>({error:'Confirmação indisponível'})})});
  await openCompletion(s);const f=form();await submit(s,f);
  assert.match(s.el('#feedback').textContent,/Confirmação indisponível/);assert.equal(f.button.disabled,false);
  await submit(s,f);const writes=s.requests.filter(r=>r.method==='POST');
  assert.equal(writes.length,2);assert.equal(writes[0].body.request_id,writes[1].body.request_id);
});

test('reabertura mantém motivo, histórico e operação própria, sem inventar confirmação de cumprimento',async()=>{
  const s=await setup('lourenco',{allowUpdates:true,taskOverrides:{phase:'Concluído',sync:'synced'}});
  await openCompletion(s);assert.match(s.el('#completion').innerHTML,/Confirmar reabertura/);
  await submit(s,form('Reabertura solicitada'));const payload=s.requests.find(r=>r.method==='POST').body;
  assert.equal(payload.action,'reopen');assert.equal(payload.reason,'Reabertura solicitada');
  assert.equal('evidence' in payload,false);assert.equal('filing_confirmed' in payload,false);
});
