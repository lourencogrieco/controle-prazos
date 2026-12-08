"""Forced-command upload relay: encrypted bytes only, one fixed OneDrive folder.
The existing Microsoft authorization is used through its normal token helper;
no agent configuration or credentials are copied or changed.
"""
import datetime as dt,fcntl,hashlib,json,os,subprocess,sys,tempfile,urllib.request,urllib.parse
from pathlib import Path
ACCOUNT='lourenco@ngadvogados.com.br'
DRIVE='b!kbPZqW0q2ESEWs3oi8UjucA9CbXp2mNEty-FVYeS6o05xe2fTiXpRohidQ_wESqO'
FOLDER='01QII2WP5SFXCLAF25RZDZM5YNXZD2HHV4'
MAX_BYTES=160*1024*1024

def receive():
 os.umask(0o077);root=Path('/var/lib/ng-legalhub-backup-relay');root.mkdir(mode=0o700,parents=True,exist_ok=True)
 with open(root/'upload.lock','a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  with tempfile.TemporaryDirectory(prefix='encrypted-',dir=root) as tmp:
   p=Path(tmp)/'archive.cms';sha=hashlib.sha256();size=0
   with open(p,'wb') as out:
    while b:=sys.stdin.buffer.read(1024*1024):
     size+=len(b)
     if size>MAX_BYTES:raise ValueError('Encrypted archive exceeds limit')
     sha.update(b);out.write(b)
   if size<1024:raise ValueError('Encrypted archive too small')
   parsed=subprocess.run(['openssl','cms','-cmsout','-inform','DER','-in',str(p),'-out',os.devnull],capture_output=True)
   if parsed.returncode:raise ValueError('Invalid encrypted CMS archive')
   auth=subprocess.run(['ortie','-c','/root/.config/ortie/onedrive.toml','-a','onedrive','token','show'],capture_output=True,text=True,timeout=45)
   if auth.returncode or not auth.stdout.strip():raise ValueError('Microsoft connection unavailable')
   token=auth.stdout.strip()
   def api(path,method='GET',data=None,ctype='application/json'):
    req=urllib.request.Request('https://graph.microsoft.com/v1.0'+path,method=method,data=data,headers={'Authorization':'Bearer '+token,'Content-Type':ctype})
    with urllib.request.urlopen(req,timeout=120) as r:return json.load(r)
   user=api('/me?$select=mail,userPrincipalName')
   if (user.get('userPrincipalName') or user.get('mail','')).lower()!=ACCOUNT:raise ValueError('Wrong Microsoft identity')
   base='/drives/'+DRIVE+'/items/'+FOLDER
   permissions=api(base+'/permissions').get('value',[])
   if not permissions:raise ValueError('Folder permissions unavailable')
   for permission in permissions:
    who=permission.get('grantedToV2',permission.get('grantedTo',{})).get('user',{})
    if permission.get('link') or 'owner' not in permission.get('roles',[]) or who.get('email','').lower()!=ACCOUNT:raise ValueError('Backup folder sharing changed; upload blocked')
   checksum=sha.hexdigest();name='legalhub-'+dt.datetime.now(dt.timezone.utc).strftime('%Y%m%d')+'-'+checksum+'.tar.cms'
   uploaded=api(base+':/'+urllib.parse.quote(name,safe='')+':/content?@microsoft.graph.conflictBehavior=fail','PUT',p.read_bytes(),'application/octet-stream')
   if uploaded.get('size')!=size:raise ValueError('Remote size mismatch')
   # Verify the bytes actually held by OneDrive, not just HTTP success.
   metadata=api('/drives/'+DRIVE+'/items/'+uploaded['id'])
   download=metadata.get('@microsoft.graph.downloadUrl','')
   u=urllib.parse.urlsplit(download)
   if u.scheme!='https' or not u.hostname or not u.hostname.endswith('.sharepoint.com'):raise ValueError('Invalid OneDrive download URL')
   req=urllib.request.Request(download)
   remote=hashlib.sha256();count=0
   with urllib.request.urlopen(req,timeout=120) as r:
    while b:=r.read(1024*1024):
     count+=len(b)
     if count>MAX_BYTES:raise ValueError('Remote object exceeds limit')
     remote.update(b)
   if count!=size or remote.hexdigest()!=checksum:raise ValueError('Remote hash mismatch')
   receipt={'ok':True,'file_id':uploaded['id'],'sha256':checksum,'bytes':size}
   (root/'last-receipt.json').write_text(json.dumps(receipt));print(json.dumps(receipt))
if __name__=='__main__':
 try:receive()
 except Exception as e:
  print(json.dumps({'ok':False,'error_type':type(e).__name__}),file=sys.stderr);sys.exit(1)
