"""Decrypt and verify a v2 backup; optionally restore all native data into a
new disposable LOCAL PostgreSQL database, never a remote/production database.
"""
from pathlib import Path
import argparse,hashlib,json,os,re,sqlite3,subprocess,tarfile,tempfile,uuid

def verify(archive,cert,key,postgres=False):
 os.umask(0o077)
 with tempfile.TemporaryDirectory(prefix='legalhub-recovery-') as td:
  work=Path(td)
  r=subprocess.run(['openssl','cms','-decrypt','-binary','-inform','DER','-in',str(archive),'-recip',str(cert),'-inkey',str(key),'-out',str(work/'archive.tar')],capture_output=True)
  if r.returncode:raise RuntimeError('Decryption or authentication failed')
  with tarfile.open(work/'archive.tar') as tar:
   m=json.load(tar.extractfile('manifest.json'))
   for name,expected in m.get('hashes',m.get('files',{})).items():
    if hashlib.sha256(tar.extractfile(name).read()).hexdigest()!=expected:raise RuntimeError('Archive hash mismatch')
   for f in m.get('files',[]) if m.get('version')==2 else []:
    if hashlib.sha256(tar.extractfile(f['file']).read()).hexdigest()!=f['sha256']:raise RuntimeError('Attachment hash mismatch')
   (work/'prazos.sqlite').write_bytes(tar.extractfile('prazos.sqlite').read())
   with sqlite3.connect(work/'prazos.sqlite') as db:
    if db.execute('pragma integrity_check').fetchone()[0]!='ok':raise RuntimeError('SQLite restore failed')
   if m.get('version')==2:
    raw=tar.extractfile('postgres-snapshot.json').read().decode();data=json.loads(raw)
   else:raw='';data={}
  restored=0
  if postgres:
   if not raw:raise ValueError('Logical snapshot required for typed restore test')
   dbname='ng_restore_'+uuid.uuid4().hex[:12]
   base=['-h','/tmp','-p','55439']
   subprocess.run(['createdb',*base,dbname],check=True,capture_output=True)
   try:
    token='snapshot_'+uuid.uuid4().hex
    assert '$'+token+'$' not in raw
    sql=["set time zone 'UTC';create schema recovered;create table recovery_payload(data jsonb);",'insert into recovery_payload values($'+token+'$'+raw+'$'+token+'$::jsonb);']
    aliases={'text':'text','uuid':'uuid','integer':'integer','bigint':'bigint','smallint':'smallint','numeric':'numeric','boolean':'boolean','date':'date','timestamp with time zone':'timestamptz','timestamp without time zone':'timestamp','time without time zone':'time','time with time zone':'timetz','double precision':'double precision','real':'real','jsonb':'jsonb','json':'json','bytea':'bytea','character varying':'text','character':'text'}
    def ident(n):
     if not re.fullmatch('[a-z_][a-z_0-9]*',n):raise ValueError('Unexpected schema identifier')
     return '"'+n+'"'
    for table in data['tables']:
     columns=[c for c in data['schema_columns'] if c['table_name']==table]
     columns.sort(key=lambda c:c['ordinal_position'])
     defs=[]
     for c in columns:
      typ=aliases.get(c['data_type'])
      if c['data_type']=='ARRAY' and c['udt_name'].startswith('_'):
       inner=c['udt_name'][1:];typ={'text':'text[]','uuid':'uuid[]','int4':'integer[]'}.get(inner)
      if not typ:raise ValueError('Unsupported restoration data type')
      defs.append(ident(c['column_name'])+' '+typ)
     name=ident(table)
     sql.append('create table recovered.'+name+'('+','.join(defs)+');')
     sql.append("insert into recovered."+name+" select * from jsonb_populate_recordset(null::recovered."+name+",(select data->'tables'->'"+table+"' from recovery_payload));")
     sql.append("DO $$begin if exists((select to_jsonb(r) from recovered."+name+" r except all select value from jsonb_array_elements((select data->'tables'->'"+table+"' from recovery_payload))) union all (select value from jsonb_array_elements((select data->'tables'->'"+table+"' from recovery_payload)) except all select to_jsonb(r) from recovered."+name+" r)) then raise exception 'Typed round trip mismatch: "+table+"'; end if; end$$;")
     restored+=1
    file=work/'restore.sql';file.write_text('\n'.join(sql))
    r=subprocess.run(['psql',*base,'-d',dbname,'-X','-v','ON_ERROR_STOP=1','-f',str(file)],capture_output=True)
    if r.returncode:
     hit=re.search(r'Typed round trip mismatch: ([a-z_0-9]+)',r.stderr.decode())
     if hit:
      table=hit[1];name=ident(table)
      diagnostic="select distinct k from recovered."+name+" r cross join lateral jsonb_object_keys(to_jsonb(r)) k join jsonb_array_elements((select data->'tables'->'"+table+"' from recovery_payload)) e on e->>'id'=to_jsonb(r)->>'id' where to_jsonb(r)->k is distinct from e->k;"
      fields=subprocess.run(['psql',*base,'-d',dbname,'-At','-c',diagnostic],capture_output=True,text=True)
      print('Restoration fields requiring normalization:',fields.stdout.strip())
     log=Path.home()/'Documents'/'Backups Legal Hub'/'restore-private-error.log';log.write_bytes(r.stderr);log.chmod(0o600)
     raise RuntimeError('Typed restore check failed; protected local log available')
   finally:subprocess.run(['dropdb',*base,dbname],check=True,capture_output=True)
  print(json.dumps({'decrypt':'ok','hashes':'ok','sqlite_restore':'ok','objects_verified':len(m.get('files',[])) if m.get('version')==2 else 0,'native_tables_restored_and_compared':restored}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('archive',type=Path);p.add_argument('--cert',type=Path,required=True);p.add_argument('--key',type=Path,required=True);p.add_argument('--local-postgres',action='store_true');a=p.parse_args();verify(a.archive,a.cert,a.key,a.local_postgres)
