const test=require('node:test'),assert=require('node:assert/strict');const {setup}=require('./helpers/prazos-fixture.cjs');
test('status exige recibo recente e não oculta falhas com um sucesso antigo',async()=>{
 const s=await setup();assert.match(s.el('#backup-health').textContent,/requer conferência/);
 s.data.meta.backup_status='ok';s.data.meta.backup_last_success='2026-12-07T14:00:00Z';
 await s.timers[0]();await s.settle();assert.match(s.el('#backup-health').textContent,/confirmado no OneDrive/);
 s.data.meta.backup_status='error';await s.timers[0]();await s.settle();assert.match(s.el('#backup-health').textContent,/requer conferência/);assert.match(s.el('#backup-health').textContent,/Última cópia confirmada/);
 s.data.meta.backup_status='ok';s.data.meta.backup_last_success='2026-12-01T14:00:00Z';await s.timers[0]();await s.settle();assert.match(s.el('#backup-health').textContent,/requer conferência/);
 assert.ok(s.requests.every(r=>r.method==='GET'));
});
