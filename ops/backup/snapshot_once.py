"""Manual encrypted snapshot. DB credentials arrive on stdin; never logged.
This does not implement scheduling or restore into production.
"""
import datetime as dt,hashlib,json,os,sqlite3,subprocess,tarfile,tempfile
from pathlib import Path

def run(args,**kw):
 r=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kw)
 if r.returncode:
  log=Path('/var/lib/ng-legalhub-backup/last-error.log');log.write_bytes(r.stderr);log.chmod(0o600)
  raise RuntimeError('Backup command failed: '+Path(args[0]).name+'; see protected last-error.log')
 return r.stdout

def snapshot(pg,certificate,output):
 os.umask(0o077);output=Path(output);output.mkdir(mode=0o700,parents=True,exist_ok=True)
 if not Path(certificate).is_file():raise ValueError('Public recovery certificate missing')
 stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
 with tempfile.TemporaryDirectory(prefix='ng-legalhub-backup-',dir='/run') as tmp:
  work=Path(tmp);envfile=work/'postgres.env'
  allow={'PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE'}
  if set(pg)-allow or not all(pg.get(k) for k in allow):raise ValueError('Database connection is incomplete')
  if any('\n' in str(v) or '\r' in str(v) for v in pg.values()):raise ValueError('Invalid connection format')
  envfile.write_text(''.join(k+'='+str(v)+'\n' for k,v in pg.items())+'PGSSLMODE=require\nPGOPTIONS=-c default_transaction_read_only=on\n');envfile.chmod(0o600)
  docker=['docker','run','--rm','--network','host','--memory=512m','--cpus=0.5','--env-file',str(envfile),'-v',str(work)+':/out','postgres:17-alpine']
  run(docker+['pg_dump','--role=postgres','--format=custom','--no-owner','--no-acl','--schema=public','--schema=auth','--schema=storage','--lock-wait-timeout=15s','--file=/out/database.dump'])
  toc=run(docker+['pg_restore','--list','/out/database.dump'])
  if b'TABLE DATA public prazos_lhub' not in toc or b'TABLE DATA auth users' not in toc:raise RuntimeError('Required database sections missing')
  envfile.unlink()
  source='file:/var/lib/ng-prazos/prazos.sqlite?mode=ro'
  with sqlite3.connect(source,uri=True) as src,sqlite3.connect(work/'prazos.sqlite') as dst:
   src.backup(dst)
   if dst.execute('pragma integrity_check').fetchone()[0]!='ok':raise RuntimeError('SQLite integrity check failed')
   counts={name:dst.execute('select count(*) from '+name).fetchone()[0] for name in ['tasks','audit','outbox']}
  manifest={'version':1,'created_utc':stamp,'postgres_schemas':['public','auth','storage'],'sqlite_counts':counts,
    'files':{n:hashlib.sha256((work/n).read_bytes()).hexdigest() for n in ['database.dump','prazos.sqlite']},
    'storage_objects_included':False,'notes':'Database dump contains storage metadata, not uploaded object bytes. PostgreSQL and SQLite have separate consistent snapshots.'}
  (work/'manifest.json').write_text(json.dumps(manifest,indent=2))
  with tarfile.open(work/'snapshot.tar','w') as tar:
   for n in ['database.dump','prazos.sqlite','manifest.json']:tar.add(work/n,arcname=n)
   tar.add('/etc/ng-prazos/config.json',arcname='private-config/ng-prazos.json')
   for f in Path('/opt/ng-prazos').glob('*.py'):tar.add(f,arcname='ng-prazos-code/'+f.name)
  dest=output/('legalhub-'+stamp+'.tar.cms');part=dest.with_suffix('.part')
  run(['openssl','cms','-encrypt','-aes-256-gcm','-binary','-outform','DER','-in',str(work/'snapshot.tar'),'-out',str(part),str(certificate)])
  if part.stat().st_size<1024:raise RuntimeError('Encrypted archive is unexpectedly small')
  part.chmod(0o600);part.replace(dest)
  result={'ok':True,'file':str(dest),'sha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'encrypted_bytes':dest.stat().st_size,'sqlite_integrity':'ok','pg_archive_list':'ok'}
  print(json.dumps(result))
  return result
if __name__=='__main__':
 import sys
 snapshot(json.load(sys.stdin),'/etc/ng-legalhub-backup/recovery-public.pem','/var/lib/ng-legalhub-backup')
