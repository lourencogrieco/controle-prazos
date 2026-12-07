import tempfile,unittest
from pathlib import Path
from store import Store
from test_store import pub,row,req
class AgendaDedupTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.s=Store(Path(self.tmp.name)/'db')
  self.s.ingest([pub()],'lucca');p=self.s.snapshot()['publications'][0]
  self.s.create_task(req(publication_id=p['id'],publication_version=p['version'],title='Manifestar',due='2026-12-07',lawyer='lucca'),'lucca')
 def tearDown(self):self.tmp.cleanup()
 def test_same_title_links_and_preserves_local_completion(self):
  with self.s.db() as c:c.execute("update tasks set phase='Concluído'")
  self.s.import_agenda([row()]);self.s.import_agenda([row()]);d=self.s.snapshot()
  self.assertEqual(len(d['tasks']),1);self.assertEqual(d['tasks'][0]['phase'],'Concluído');self.assertEqual(d['agenda_reviews'],[])
 def different_wording(self):return row(title='1234567-00.2026.8.26.0001 Cumprir despacho')
 def test_wording_difference_waits_without_duplicate_or_repeated_review(self):
  self.s.import_agenda([self.different_wording()]);self.s.import_agenda([self.different_wording()]);d=self.s.snapshot()
  self.assertEqual(len(d['tasks']),1);self.assertEqual(len(d['agenda_reviews']),1)
  with self.s.db() as c:self.assertEqual(c.execute("select count(*) from audit where action='duplicate_review'").fetchone()[0],1)
 def test_confirm_same_links_without_second_task_and_replay(self):
  self.s.import_agenda([self.different_wording()]);d=self.s.snapshot();r=d['agenda_reviews'][0]
  action=req(source_id=r['source_id'],fingerprint=r['fingerprint'],decision='same',task_id=d['tasks'][0]['id'],confirmed=True,reason='Mesmo evento conferido')
  self.s.resolve_agenda_review(action,'lourenco');self.s.resolve_agenda_review(action,'lourenco');self.s.import_agenda([self.different_wording()])
  self.assertEqual(len(self.s.snapshot()['tasks']),1);self.assertEqual(self.s.snapshot()['agenda_reviews'],[])
 def test_different_act_is_not_deleted_or_merged_by_case_number(self):
  self.s.import_agenda([self.different_wording()]);r=self.s.snapshot()['agenda_reviews'][0]
  self.s.resolve_agenda_review(req(source_id=r['source_id'],fingerprint=r['fingerprint'],decision='different',confirmed=True,reason='Outro evento conferido'),'lourenco')
  self.s.import_agenda([self.different_wording()]);self.assertEqual(len(self.s.snapshot()['tasks']),2)
 def test_changed_remote_record_requires_new_comparison(self):
  self.s.import_agenda([self.different_wording()]);r=self.s.snapshot()['agenda_reviews'][0];new=self.different_wording();new['data']='2026-12-08';self.s.import_agenda([new])
  with self.assertRaises(ValueError):self.s.resolve_agenda_review(req(source_id=r['source_id'],fingerprint=r['fingerprint'],decision='different',confirmed=True,reason='Comparação antiga'),'lourenco')
 def test_possible_duplicate_blocks_pending_remote_creation_until_resolved(self):
  with self.s.db() as c:
   t=c.execute('select id from tasks').fetchone()['id']
   c.execute("update tasks set sync_target='claudinho',sync='pending'")
   c.execute("insert into outbox(id,task_id,action,expected_json,changes_json,created) values('test-create',?,'create','{}','{}','2026-12-07')",(t,))
  self.s.import_agenda([self.different_wording()]);r=self.s.snapshot()['agenda_reviews'][0]
  with self.s.db() as c:self.assertEqual(c.execute("select state from outbox").fetchone()[0],'conflict')
  self.s.resolve_agenda_review(req(source_id=r['source_id'],fingerprint=r['fingerprint'],decision='same',task_id=t,confirmed=True,reason='Mesmo ato confirmado'),'lourenco')
  with self.s.db() as c:self.assertEqual(c.execute("select state from outbox").fetchone()[0],'done')
  self.assertEqual(len(self.s.snapshot()['tasks']),1)
 def test_unformatted_process_number_is_also_compared(self):
  remote=row(title='12345670020268260001 Cumprir despacho')
  self.s.import_agenda([remote]);d=self.s.snapshot()
  self.assertEqual(len(d['tasks']),1);self.assertEqual(len(d['agenda_reviews']),1)
if __name__=='__main__':unittest.main()
