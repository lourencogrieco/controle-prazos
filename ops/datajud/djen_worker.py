"""7am DJEN intake into the existing Legal Hub deadline engine; no agent changes.
Only publications carrying the lawyer's exact OAB/SP are accepted.
"""
import argparse,datetime as dt,fcntl,json,re,time,urllib.request,urllib.parse,subprocess
from pathlib import Path
from zoneinfo import ZoneInfo
BASE='https://comunicaapi.pje.jus.br/api/v1/comunicacao'
LAWYERS={'lourenco':('390928','Lourenco Grieco Neto'),'lucca':('487968','Lucca Blois Rodrigues Ventura'),'jeronimo':('272305','Jose Jeronimo Nogueira de Lima')}
def belongs(item,number):
 return any(re.sub(r'\D','',str(a.get('advogado',{}).get('numero_oab',''))).lstrip('0')==number and str(a.get('advogado',{}).get('uf_oab','')).upper()=='SP' for a in item.get('destinatarioadvogados',[]))
def get(params):
 # Same IPv4 transport as the office's already validated DJEN collector.
 url=BASE+'?'+urllib.parse.urlencode(params)
 result=subprocess.run(['curl','-4','--silent','--show-error','--proto','=https','--connect-timeout','10','--max-time','40','-H','Accept: application/json','--write-out','\n%{http_code}',url],capture_output=True,text=True)
 if result.returncode:raise TimeoutError('Transporte oficial indisponível')
 body,_,status=result.stdout.rpartition('\n')
 if status!='200':raise ValueError('DJEN HTTP '+status)
 return json.loads(body)
def collect(number,start,end,fetch=get):
 items={};expected=None
 for page in range(1,101):
  d=fetch(dict(numeroOab=number,ufOab='SP',dataDisponibilizacaoInicio=start,dataDisponibilizacaoFim=end,pagina=page,itensPorPagina=100))
  rows,count=d.get('items'),d.get('count')
  if not isinstance(rows,list) or not isinstance(count,int) or not 0<=count<10000:raise ValueError('Resposta DJEN inválida')
  if expected is not None and count!=expected:raise ValueError('Contagem mudou durante paginação')
  expected=count
  for item in rows:
   if not isinstance(item,dict) or not item.get('id') or not item.get('siglaTribunal'):raise ValueError('Ato sem identidade oficial')
   items[str(item['id'])]=item
  if len(items)==count:return [i for i in items.values() if belongs(i,number)]
  if not rows or len(items)>count:raise ValueError('Resposta DJEN truncada')
 raise ValueError('Limite de paginação')
def run(cfg,dry_run=False):
 root=Path(cfg['state_dir']);root.mkdir(parents=True,exist_ok=True)
 with open(root/'djen.lock','a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  now=dt.datetime.now(ZoneInfo('America/Sao_Paulo'));end=now.date();start=end-dt.timedelta(days=7)
  report={'started_at':now.isoformat(),'dry_run':dry_run,'lawyers':{},'complete':True}
  for who,(number,name) in LAWYERS.items():
   try:
    items=collect(number,start.isoformat(),end.isoformat());inserted=0
    if not dry_run:
     for offset in range(0,max(1,len(items)),100):
      req=urllib.request.Request(cfg['intake_url'],data=json.dumps({'items':items[offset:offset+100],'source_checked_at':now.isoformat()},ensure_ascii=False).encode(),headers={'Authorization':'Bearer '+cfg['tokens'][who],'Content-Type':'application/json'})
      with urllib.request.urlopen(req,timeout=30) as r:receipt=json.load(r)
      if receipt.get('ok') is not True:raise ValueError('Gravação não confirmada')
      inserted+=receipt['imported']
    report['lawyers'][who]={'ok':True,'found':len(items),'imported':inserted}
   except Exception as e:
    report['complete']=False;report['lawyers'][who]={'ok':False,'error':type(e).__name__,'message':str(e)[:100] if isinstance(e,ValueError) else 'Coleta incompleta; não equivale a ausência de publicações.'}
   time.sleep(1)
  if not dry_run:
   p=root/'djen-last-run.json';tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2));tmp.replace(p)
  print(json.dumps(report,ensure_ascii=False));return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--dry-run',action='store_true');args=p.parse_args()
 r=run(json.loads(Path(args.config).read_text()),args.dry_run)
 if not r['complete']:raise SystemExit(1)
