import tempfile,unittest,uuid
from pathlib import Path
from store import Store

class CompletionAuthorTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.s=Store(Path(self.tmp.name)/'db')
  self.s.manual_task(self.req(client='Exemplo',title='Prazo de laboratório',due='2026-12-08',lawyer='lucca',reason='Exemplo isolado'),'lucca')
  self.id=self.s.snapshot()['tasks'][0]['id']
 def tearDown(self):self.tmp.cleanup()
 def req(self,**kw):return dict(kw,request_id=uuid.uuid4().hex)
 def task(self):return self.s.snapshot()['tasks'][0]
 def change(self,actor,action):
  d=self.req(version=self.task()['version'],action=action,reason='Conferência isolada',evidence='Confirmação sintética')
  self.s.update(self.id,d,actor);return d
 def test_actor_not_responsible_and_replay_and_reopen(self):
  d=self.change('jeronimo','complete');self.s.update(self.id,d,'jeronimo')
  self.assertEqual(self.task()['lawyer'],'lucca');self.assertEqual(self.task()['completed_by'],'jeronimo')
  with self.s.db() as c:self.assertEqual(c.execute("select count(*) from audit where action='complete'").fetchone()[0],1)
  self.change('lucca','reopen');self.assertNotIn('completed_by',self.task())
  self.change('lucca','complete');self.assertEqual(self.task()['completed_by'],'lucca')
  with self.s.db() as c:self.assertEqual(c.execute("select count(*) from audit where action='complete'").fetchone()[0],2)
 def test_metadata_does_not_steal_credit(self):
  self.change('jeronimo','complete')
  self.s.update(self.id,self.req(version=self.task()['version'],action='metadata',lawyer='lourenco',reason='Mudar responsável'),'lourenco')
  self.assertEqual(self.task()['completed_by'],'jeronimo')
 def test_remote_ack_preserves_actor_and_outbox(self):
  # Set up a synthetic personal Claudinho source, never call its API.
  import json
  remote={'id':'source','tipo':'Prazo','titulo':'Prazo de laboratório','data':'2026-12-08','hora':'','status':'pendente'}
  with self.s.db() as c:c.execute("update tasks set lawyer='lourenco',sync_target='claudinho',source_id='source',source_json=? where id=?",(json.dumps(remote),self.id))
  d=self.change('jeronimo','complete');self.s.update(self.id,d,'jeronimo')
  self.assertEqual(self.task()['phase'],'Baixa em conferência')
  self.s.import_agenda([dict(remote,status='concluido')])
  self.assertEqual(self.task()['phase'],'Concluído');self.assertEqual(self.task()['completed_by'],'jeronimo')
  with self.s.db() as c:
   self.assertEqual(c.execute('select count(*) from outbox').fetchone()[0],1)
   self.assertEqual(c.execute('select state from outbox').fetchone()[0],'done')
 def test_no_guess_for_imported_or_changed_remote_status(self):
  with self.s.db() as c:
   c.execute("update tasks set phase='Concluído' where id=?",(self.id,))
  self.assertEqual(self.task()['completed_by'],'')
 def test_snapshot_never_changes_domain_rows(self):
  self.change('lucca','complete')
  with self.s.db() as c:before=list(c.iterdump())
  self.s.snapshot();self.s.snapshot()
  with self.s.db() as c:self.assertEqual(before,list(c.iterdump()))
 def test_personal_source_without_owner_is_visible_without_mutating_row_or_completion_author(self):
  with self.s.db() as c:
   c.execute("update tasks set source_id='source',sync_target='claudinho',lawyer='',phase='Concluído' where id=?",(self.id,))
   before=list(c.iterdump())
  task=self.task();self.assertEqual(task['lawyer'],'lourenco');self.assertEqual(task['completed_by'],'')
  with self.s.db() as c:self.assertEqual(before,list(c.iterdump()))
 def test_personal_source_does_not_override_explicit_partner_or_native_unassigned(self):
  with self.s.db() as c:c.execute("update tasks set source_id='source',sync_target='claudinho',lawyer='lucca' where id=?",(self.id,))
  self.assertEqual(self.task()['lawyer'],'lucca')
  with self.s.db() as c:c.execute("update tasks set source_id=NULL,sync_target='legalhub',lawyer='' where id=?",(self.id,))
  self.assertEqual(self.task()['lawyer'],'')
 def test_personal_import_sync_reopen_and_replay(self):
  remote={'id':'personal-test','tipo':'Prazo','titulo':'Outra providência','data':'2026-12-09','hora':'','status':'Concluído'}
  def item():
   return next(t for t in self.s.snapshot()['tasks'] if t['source_id']==remote['id'])
  self.s.import_agenda([remote])
  self.assertEqual(item()['completed_by'],'lourenco')
  self.s.import_agenda([dict(remote,status='Pendente')])
  self.assertNotIn('completed_by',item())
  self.s.import_agenda([remote]);self.s.import_agenda([remote])
  self.assertEqual(item()['completed_by'],'lourenco')
  with self.s.db() as c:c.execute("update tasks set sync_target='legalhub' where id=?",(item()['id'],))
  self.assertEqual(item()['completed_by'],'')
