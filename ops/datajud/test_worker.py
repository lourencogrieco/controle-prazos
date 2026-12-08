import unittest,tempfile,json
from pathlib import Path
from unittest.mock import patch
import worker
N='61006025420268260625'
class Tests(unittest.TestCase):
 def test_canonical_replay_and_exact_case(self):
  m={'nome':'Intimação','codigo':1,'dataHora':'2026-12-01T10:00:00-03:00'}
  r=worker.normalize({'hits':{'hits':[{'_source':{'numeroProcesso':N,'movimentos':[m,dict(m,dataHora='2026-12-01T13:00:00Z')]}},{'_source':{'numeroProcesso':'1'*20,'movimentos':[m]}}]}},N)
  self.assertEqual(len(r['movimentos']),1);self.assertTrue(r['movimentos'][0]['isIntimacao'])
 def test_outage_stops_and_preserves_status(self):
  calls=[]
  def fake(url,body,headers):
   calls.append((url,body))
   if url.endswith('datajud_job_pastas'):return [{'id':'one','numero':N},{'id':'two','numero':N}]
   if url.endswith('datajud_sync_pasta'):return {'ok':True,'inserted':0}
   raise worker.UpstreamError(429)
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',fake):
   r=worker.run({'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test','api_key':'test'},force=True)
   self.assertFalse(r['complete']);self.assertEqual(r['inserted'],0);self.assertEqual(len(r['errors']),1)
   self.assertEqual(len(calls),3);self.assertEqual(calls[-1][1]['p_payload']['status'],'error')
 def test_successful_replay_skips_second_daily_scan(self):
  def fake(url,body,headers):
   if url.endswith('datajud_job_pastas'):return [{'id':'one','numero':N}]
   if url.endswith('datajud_sync_pasta'):return {'ok':True,'inserted':1}
   return {'hits':{'hits':[{'_source':{'numeroProcesso':N,'movimentos':[{'dataHora':'2026-12-01T13:00:00Z','codigo':1,'nome':'Distribuição'}]}}]}}
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',fake),patch.object(worker.time,'sleep'):
   cfg={'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test','api_key':'test'}
   r=worker.run(cfg);self.assertTrue(r['complete']);self.assertEqual(r['inserted'],1)
   with patch.object(worker,'request',side_effect=AssertionError('repeated scan')):self.assertTrue(worker.run(cfg)['complete'])
 def test_bulk_keeps_each_case_separate(self):
  other='11322495920258260053';saved={};queries=[]
  def fake(url,body,headers):
   if url.endswith('datajud_job_pastas'):return [{'id':'one','numero':N},{'id':'two','numero':other}]
   if url.endswith('datajud_sync_pasta'):
    saved[body['p_pasta_id']]=body['p_payload'];return {'ok':True,'inserted':1}
   queries.append(body)
   return {'hits':{'total':{'value':2},'hits':[{'_source':{'numeroProcesso':n,'movimentos':[{'dataHora':'2026-12-01T13:00:00Z','codigo':i,'nome':'Movimento'}]}} for i,n in enumerate([N,other],1)]}}
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',fake),patch.object(worker.time,'sleep'):
   r=worker.run({'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test','api_key':'test'})
   self.assertTrue(r['complete']);self.assertEqual(len(queries),1)
   self.assertEqual(saved['one']['movimentos'][0]['codigo'],1);self.assertEqual(saved['two']['movimentos'][0]['codigo'],2)
 def test_partial_response_saves_only_confirmed_hits_without_false_absence(self):
  other='11322495920258260053';saved={}
  def fake(url,body,headers):
   if url.endswith('datajud_job_pastas'):return [{'id':'one','numero':N},{'id':'federal','numero':'00000000120264030001'},{'id':'two','numero':other}]
   if url.endswith('datajud_sync_pasta'):
    saved[body['p_pasta_id']]=body['p_payload'];return {'ok':True,'inserted':len(body['p_payload']['movimentos'])}
   return {'timed_out':False,'_shards':{'failed':1},'hits':{'hits':[{'_source':{'numeroProcesso':N,'movimentos':[{'dataHora':'2026-12-01T13:00:00Z','codigo':1,'nome':'Distribuição'}]}}]}}
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',fake),patch.object(worker.time,'sleep'):
   r=worker.run({'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test','api_key':'test'})
   self.assertFalse(r['complete']);self.assertEqual(r['inserted'],1);self.assertEqual(r['not_found'],0)
   self.assertEqual(saved['one']['status'],'partial');self.assertEqual(saved['two']['status'],'error')
   self.assertNotIn('federal',saved);self.assertEqual(r['checked'],2)
 def test_rejected_execution_is_overload_not_identity_or_quota_failure(self):
  self.assertTrue(worker.upstream_overloaded({'error':{'caused_by':{'type':'es_rejected_execution_exception'}}}))
  self.assertFalse(worker.upstream_overloaded({'error':{'type':'security_exception'}}))
 def test_selected_case_does_not_mark_the_full_daily_batch_complete(self):
  def fake(url,body,headers):
   if url.endswith('datajud_job_pastas'):return [{'id':'one','numero':N},{'id':'two','numero':'11322495920258260053'}]
   if url.endswith('datajud_sync_pasta'):return {'ok':True,'inserted':0}
   return {'hits':{'hits':[{'_source':{'numeroProcesso':N,'movimentos':[]}}]}}
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',fake),patch.object(worker.time,'sleep'):
   cfg={'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test','api_key':'test'}
   r=worker.run(cfg,numero=N)
   self.assertEqual(r['scope'],'case');self.assertEqual(r['total'],1);self.assertFalse((Path(tmp)/'last-run.json').exists())
   r=worker.run(cfg);self.assertEqual(r['total'],2)
 def test_check_always_reads_even_after_daily_success(self):
  with tempfile.TemporaryDirectory() as tmp,patch.object(worker,'request',return_value=[]) as api:
   cfg={'state_dir':tmp,'supabase_url':'https://example.test','job_token':'test','publishable_key':'test'}
   worker.run(cfg)
   api.reset_mock()
   result=worker.run(cfg,check=True)
   self.assertEqual(result['writes'],0)
   self.assertTrue(api.call_args.args[0].endswith('datajud_job_pastas'))
if __name__=='__main__':unittest.main()
