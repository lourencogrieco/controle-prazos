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
if __name__=='__main__':unittest.main()
