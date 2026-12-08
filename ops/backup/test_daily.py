import contextlib,hashlib,importlib.util,io,json,sqlite3,subprocess,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
SPEC=importlib.util.spec_from_file_location('backup_daily',Path(__file__).with_name('daily.py'))
m=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(m)
class Response(io.BytesIO):
 def __enter__(self):return self
 def __exit__(self,*a):self.close()
class BackupTests(unittest.TestCase):
 def test_read_limits(self):
  with self.assertRaises(ValueError):m.safe_read(io.BytesIO(b'xxxx'),3)
 def run_backup(self,wrong_hash=False,foreign_file=False):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);(root/'output').mkdir();(root/'runtime').mkdir()
   db=sqlite3.connect(root/'source.sqlite');db.execute('create table example(id text)');db.execute("insert into example values('fixture')");db.commit();db.close()
   subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(root/'key'),'-out',str(root/'cert'),'-days','1','-subj','/CN=fixture'],capture_output=True,check=True)
   cfg={'output':str(root/'output'),'runtime':str(root/'runtime'),'sqlite':str(root/'source.sqlite'),'certificate':str(root/'cert'),'read_key':'fixture','upload_key':'fixture-key','known_hosts':'fixture-hosts','upload_host':'fixture','health_path':str(root/'health')}
   conf=root/'config.json';conf.write_text(json.dumps(cfg))
   snapshot={'office':m.OFFICE,'tables':{k:[] for k in ['pastas','prazos_lhub','tarefas_lhub','usuarios_empresa','audit_log']},'storage_objects':[],'private_fixture_marker':'plaintext_marker_should_never_leave_this_server'}
   payload={'snapshot':json.dumps(snapshot),'files':[]}
   if foreign_file:payload['files']=[{'url':'https://evil.test/a','path':'other/a'}];snapshot['storage_objects']=[{}];payload['snapshot']=json.dumps(snapshot)
   real_run=subprocess.run;received=[]
   def run(args,**kw):
    if args[0]=='ssh':
     raw=kw['stdin'].read();received.append(raw)
     return subprocess.CompletedProcess(args,0,json.dumps({'ok':True,'sha256':'wrong' if wrong_hash else hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'file_id':'fixture'}).encode(),b'')
    return real_run(args,**kw)
   # No real configuration, backend DB, Microsoft or network in these tests.
   real_tar_add=m.tarfile.TarFile.add
   def add(tar,name,*a,**kw):
    if str(name).startswith(('/etc/','/opt/')):return
    return real_tar_add(tar,name,*a,**kw)
   with patch.object(m.urllib.request,'urlopen',lambda *a,**k:Response(json.dumps(payload).encode())),patch.object(m.subprocess,'run',run),patch.object(m,'publish_health',lambda *a:None),patch.object(m.tarfile.TarFile,'add',add),contextlib.redirect_stdout(io.StringIO()):
    if wrong_hash or foreign_file:
     with self.assertRaises(RuntimeError):m.backup(str(conf))
     status=json.loads((root/'output/status.json').read_text());self.assertEqual(status['status'],'error');self.assertNotIn('last_success_utc',status)
    else:
     m.backup(str(conf));status=json.loads((root/'output/status.json').read_text());self.assertEqual(status['status'],'ok');self.assertEqual(len(received),1)
     self.assertNotIn(b'postgres-snapshot',received[0]);self.assertFalse(b'plaintext_marker_should_never_leave_this_server' in received[0], 'Private marker leaked in upload')
 def test_success_requires_encrypted_payload_and_matching_receipt(self):self.run_backup()
 def test_bad_receipt_never_marks_success(self):self.run_backup(wrong_hash=True)
 def test_foreign_attachment_is_rejected_before_upload(self):self.run_backup(foreign_file=True)
if __name__=='__main__':unittest.main()
