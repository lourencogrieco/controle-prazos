"""Consistent, fixed-office logical snapshot + attachments + SQLite; encrypted
before leaving this server. Does not call agents or mutate application records.
"""
import datetime as dt,fcntl,hashlib,json,os,sqlite3,subprocess,tarfile,tempfile,urllib.request,urllib.parse
from pathlib import Path
OFFICE='12311f74-21af-4a72-9b60-6a06399e7f87'
HOST='gcucadlnxttlxckravui.supabase.co'
MAX_BYTES=128*1024*1024

def now():return dt.datetime.now(dt.timezone.utc).isoformat()
def safe_read(response,limit=MAX_BYTES):
 b=response.read(limit+1)
 if len(b)>limit:raise ValueError('Backup exceeded configured size limit')
 return b

def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def atomic_json(path,value):
 p=Path(path);tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(value));tmp.chmod(0o600);tmp.replace(p)

def publish_health(cfg,state):
 import grp
 path=Path(cfg['health_path']);tmp=path.with_suffix('.tmp')
 health={k:state[k] for k in ['status','last_success_utc','last_attempt_utc','error_type'] if k in state}
 tmp.write_text(json.dumps(health));tmp.chmod(0o640);os.chown(tmp,0,grp.getgrnam('ng-prazos').gr_gid);tmp.replace(path)

def backup(config_path='/etc/ng-legalhub-backup/config.json'):
 os.umask(0o077);cfg=json.loads(Path(config_path).read_text());out=Path(cfg['output']);out.mkdir(parents=True,exist_ok=True)
 lock=open(out/'backup.lock','a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 state_path=out/'status.json';state=json.loads(state_path.read_text()) if state_path.exists() else {}
 try:
  with tempfile.TemporaryDirectory(dir=cfg['runtime'],prefix='snapshot-') as tmp:
   work=Path(tmp)
   req=urllib.request.Request('https://'+HOST+'/functions/v1/legalhub-backup-manifest',data=b'{}',headers={'x-legalhub-backup-key':cfg['read_key'],'Content-Type':'application/json'},method='POST')
   with urllib.request.urlopen(req,timeout=120) as r:payload=json.loads(safe_read(r))
   raw=payload['snapshot'];snapshot=json.loads(raw);files=payload['files']
   if snapshot.get('office')!=OFFICE or not all(k in snapshot.get('tables',{}) for k in ['pastas','prazos_lhub','tarefas_lhub','usuarios_empresa','audit_log']):raise ValueError('Incomplete snapshot')
   if len(files)!=len(snapshot['storage_objects']):raise ValueError('Missing attachments')
   (work/'postgres-snapshot.json').write_text(raw)
   file_map=[];total=0
   for i,f in enumerate(files):
    u=urllib.parse.urlsplit(f['url'])
    if u.scheme!='https' or u.hostname!=HOST or not u.path.startswith('/storage/v1/object/sign/') or not f['path'].startswith(OFFICE+'/'):raise ValueError('Invalid attachment source')
    with urllib.request.urlopen(f['url'],timeout=90) as r:b=safe_read(r)
    total+=len(b)
    if total>MAX_BYTES:raise ValueError('Attachments exceeded configured limit')
    name=f'object-{i:05d}.bin';(work/name).write_bytes(b)
    file_map.append({'file':name,'bucket':f['bucket'],'path':f['path'],'sha256':digest(work/name),'bytes':len(b)})
   with sqlite3.connect('file:'+cfg['sqlite']+'?mode=ro',uri=True) as source,sqlite3.connect(work/'prazos.sqlite') as target:
    source.backup(target)
    if target.execute('pragma integrity_check').fetchone()[0]!='ok':raise ValueError('SQLite integrity failure')
   stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
   manifest={'version':2,'created_utc':stamp,'office':OFFICE,'files':file_map,'tables':{k:len(v) for k,v in snapshot['tables'].items()},'hashes':{n:digest(work/n) for n in ['postgres-snapshot.json','prazos.sqlite']},'scope':'PostgreSQL logical snapshot, account identities, metadata and object bytes for the fixed office, and consistent integrated deadlines SQLite. Source snapshots are individually consistent, not a cross-database atomic transaction.'}
   (work/'manifest.json').write_text(json.dumps(manifest,indent=2))
   with tarfile.open(work/'snapshot.tar','w') as tar:
    for p in work.iterdir():
     if p.name!='snapshot.tar':tar.add(p,arcname=p.name)
    tar.add('/etc/ng-prazos/config.json',arcname='private-config/ng-prazos.json')
    for p in Path('/opt/ng-prazos').glob('*.py'):tar.add(p,arcname='ng-prazos-code/'+p.name)
   dest=out/('legalhub-'+stamp+'.tar.cms');part=dest.with_suffix('.part')
   enc=subprocess.run(['openssl','cms','-encrypt','-aes-256-gcm','-binary','-outform','DER','-in',str(work/'snapshot.tar'),'-out',str(part),cfg['certificate']],capture_output=True)
   if enc.returncode:raise RuntimeError('Encryption failed')
   part.chmod(0o600);part.replace(dest)
   with open(dest,'rb') as stream:
    uploaded=subprocess.run(['ssh','-i',cfg['upload_key'],'-oBatchMode=yes','-oIdentitiesOnly=yes','-oStrictHostKeyChecking=yes','-oUserKnownHostsFile='+cfg['known_hosts'],'-oConnectTimeout=20',cfg['upload_host']],stdin=stream,capture_output=True,timeout=240)
   if uploaded.returncode:raise RuntimeError('Offsite upload failed; encrypted local copy preserved')
   receipt=json.loads(uploaded.stdout)
   if not receipt.get('ok') or receipt.get('sha256')!=digest(dest) or receipt.get('bytes')!=dest.stat().st_size:raise RuntimeError('Offsite receipt mismatch')
   state={'status':'ok','last_success_utc':now(),'sha256':receipt['sha256'],'file_id':receipt['file_id'],'bytes':receipt['bytes'],'tables':len(manifest['tables']),'objects':len(file_map)}
   atomic_json(state_path,state)
   publish_health(cfg,state)
   # Retain 30 verified LOCAL copies. No cloud deletions.
   for p in sorted(out.glob('legalhub-*.tar.cms'))[:-30]:p.unlink()
   print(json.dumps(state))
 except Exception as e:
  state.update(status='error',last_attempt_utc=now(),error_type=type(e).__name__)
  atomic_json(state_path,state)
  publish_health(cfg,state)
  raise RuntimeError('Backup failed; see protected status file') from None
 finally:lock.close()
if __name__=='__main__':backup()
