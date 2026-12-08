"""Isolated read-only CNJ collector; saves only through office-scoped RPCs.
No agents, email, eproc sessions, Telegram or deadline dates are mutated.
"""
import argparse,datetime as dt,fcntl,json,os,time,urllib.request,urllib.error,subprocess
from pathlib import Path
from zoneinfo import ZoneInfo
STATES=['','tjac','tjal','tjap','tjam','tjba','tjce','tjdft','tjes','tjgo','tjma','tjmt','tjms','tjmg','tjpa','tjpb','tjpr','tjpe','tjpi','tjrj','tjrn','tjrs','tjro','tjrr','tjsc','tjse','tjsp','tjto']
class UpstreamError(Exception):
 def __init__(self,status,kind=None):self.status=status;self.kind=kind;super().__init__('HTTP '+str(status))
def request(url,body,headers):
 if url.startswith('https://api-publica.datajud.cnj.jus.br/'):
  # Private headers go via stdin, never process arguments or logs.
  cfg=''.join('header = '+json.dumps(k+': '+v)+'\n' for k,v in {**headers,'Content-Type':'application/json'}.items())
  r=subprocess.run(['curl','-4','--silent','--show-error','--proto','=https','--connect-timeout','10','--max-time','60','--config','-','--data',json.dumps(body),'--write-out','\n%{http_code}',url],input=cfg,capture_output=True,text=True)
  raw,_,status=r.stdout.rpartition('\n')
  if status.isdigit() and status not in ('000','200'):
   try:detail=json.loads(raw)
   except ValueError:detail={}
   raise UpstreamError(int(status), 'overloaded' if upstream_overloaded(detail) else None)
  if r.returncode:raise TimeoutError('Transporte DataJud indisponível')
  return json.loads(raw)
 req=urllib.request.Request(url,data=json.dumps(body).encode(),headers={**headers,'Content-Type':'application/json','User-Agent':'NG-LegalHub-DataJud/1'})
 try:
  with urllib.request.urlopen(req,timeout=25) as r:return json.load(r)
 except urllib.error.HTTPError as e:raise UpstreamError(e.code) from None

def upstream_overloaded(data):
 if isinstance(data,dict):return data.get('type')=='es_rejected_execution_exception' or any(upstream_overloaded(v) for v in data.values())
 if isinstance(data,list):return any(upstream_overloaded(v) for v in data)
 return False

def query_body(numbers,size=1000):
 return {'size':size,'track_total_hits':True,'_source':['numeroProcesso','grau','movimentos','tribunal'],'query':{'bool':{'filter':[{'terms':{'numeroProcesso':numbers}}]}}}

def tribunal(number):
 d=''.join(c for c in str(number) if c.isdigit())
 if len(d)!=20:raise ValueError('Número CNJ inválido')
 j,tt=d[13],int(d[14:16]);t=None
 if j=='8' and 1<=tt<=27:t=STATES[tt]
 elif j=='4' and 1<=tt<=6:t='trf'+str(tt)
 elif j=='5' and 1<=tt<=24:t='trt'+str(tt)
 elif j=='3':t='stj'
 if not t:raise ValueError('Tribunal não suportado')
 return d,'api_publica_'+t

def normalize(data,number,allow_partial=False):
 import re
 d,index=tribunal(number)
 complete=not(data.get('timed_out') or data.get('_shards',{}).get('failed',0))
 if not complete and not allow_partial:raise ValueError('Consulta DataJud incompleta')
 if not isinstance(data.get('hits',{}).get('hits'),list):raise ValueError('Resposta DataJud inválida')
 hits=[h['_source'] for h in data['hits']['hits'] if ''.join(c for c in str(h.get('_source',{}).get('numeroProcesso','')) if c.isdigit())==d]
 total=data.get('hits',{}).get('total',{})
 if isinstance(total,dict) and total.get('value',0)>100:raise ValueError('Cobertura incompleta')
 movements=[];seen=set()
 for s in hits:
  g=str(s.get('grau','')).upper();grau='G2' if g in ['G2','TR','SEGUNDO_GRAU'] else 'SUP' if g in ['SUP','SUPERIOR'] else 'G1'
  for m in s.get('movimentos',[]):
   if not m.get('dataHora'):continue
   try:
    stamp=dt.datetime.fromisoformat(m['dataHora'].replace('Z','+00:00'))
    # DataJud timestamps without zone follow the existing browser ISO convention (UTC).
    if stamp.tzinfo is None:stamp=stamp.replace(tzinfo=dt.timezone.utc)
    stamp=stamp.astimezone(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
   except ValueError:continue
   code=m.get('codigo');code=int(code) if code is not None else None
   name=str(m.get('nome') or 'Movimento sem descrição');key=(stamp,code if code is not None else name)
   if key in seen:continue
   seen.add(key);comp='; '.join(str(c.get('descricao') or c.get('nome') or '') for c in m.get('complementosTabelados',[]) if c.get('descricao') or c.get('nome'))
   movements.append(dict(dataHora=stamp,codigo=code,nome=name,grau=grau,complemento=comp or None,isIntimacao=bool(re.search(r'intima[çc]|publica[çc][aã]o.*di[aá]rio',name,re.I))))
 return dict(movimentos=movements,tribunal=index,numeroFormatado=d,found=bool(hits),complete=complete,fonte='CNJ/DataJud')

def _run(config,force=False,limit=None,check=False,numero=None):
 root=Path(config['state_dir']);root.mkdir(parents=True,exist_ok=True)
 now=dt.datetime.now(ZoneInfo('America/Sao_Paulo'));report_path=root/'last-run.json'
 if numero:
  digits,_=tribunal(numero);(root/'case-runs').mkdir(mode=0o700,exist_ok=True);report_path=root/'case-runs'/(digits+'-run.json')
 if limit and not numero:
  report_path=root/'limited-run.json'
 if not check and not force and report_path.exists():
  old=json.loads(report_path.read_text())
  if old.get('date')==now.date().isoformat() and old.get('complete'):print(json.dumps({'skipped':'already_completed_today'}));return old
 def rpc(name,body):return request(config['supabase_url']+'/rest/v1/rpc/'+name,dict(body,p_token=config['job_token']),{'apikey':config['publishable_key']})
 pastas=rpc('datajud_job_pastas',{})
 if check:
  result={'ok':True,'mode':'check','pastas':len(pastas),'writes':0}
  print(json.dumps(result));return result
 if numero:
  pastas=[p for p in pastas if ''.join(c for c in str(p['numero']) if c.isdigit())==digits]
  if not pastas:raise ValueError('Processo não cadastrado nas pastas desta integração.')
 pastas=sorted(pastas,key=lambda p:p.get('checked_at') or '')
 if limit:pastas=pastas[:limit]
 report={'date':now.date().isoformat(),'started_at':now.isoformat(),'total':len(pastas),'scope':'case' if numero else 'all','checked':0,'found':0,'not_found':0,'inserted':0,'partial':0,'errors':[],'complete':False}
 cached={};partial_batch=False
 for position,p in enumerate(pastas):
  try:
   d,index=tribunal(p['numero'])
   if p['id'] not in cached:
    # A previously fetched peer can occur after a different tribunal. Drain the cache.
    if partial_batch:continue
    peers=[]
    for q in pastas[position:]:
     try:
      qdigits,qindex=tribunal(q['numero'])
      if qindex==index and q['id'] not in cached:peers.append((q,qdigits))
     except ValueError:continue
     if len(peers)>=20:break
    data=request('https://api-publica.datajud.cnj.jus.br/'+index+'/_search',query_body([digits for q,digits in peers]),{'Authorization':'APIKey '+config['api_key']})
    hits=data.get('hits',{}).get('hits');total=data.get('hits',{}).get('total',{})
    if not isinstance(hits,list) or (isinstance(total,dict) and total.get('value',0)>1000):raise ValueError('Consulta DataJud incompleta')
    partial_batch=bool(data.get('timed_out') or data.get('_shards',{}).get('failed',0))
    for q,digits in peers:
     cached[q['id']]={'timed_out':data.get('timed_out',False),'_shards':{'failed':data.get('_shards',{}).get('failed',0)},'hits':{'hits':[h for h in hits if ''.join(c for c in str(h.get('_source',{}).get('numeroProcesso','')) if c.isdigit())==digits]}}
   data=cached[p['id']]
   result=normalize(data,d,allow_partial=True)
   result['status']=('success' if result['found'] else 'not_found') if result['complete'] else ('partial' if result['found'] else 'error')
   result['message']=('Fonte CNJ/DataJud. Metadados não substituem o teor da intimação.' if result['found'] else 'Processo ainda não localizado na base pública; dados anteriores preservados.') if result['complete'] else 'Consulta parcial do DataJud: somente andamentos confirmados foram salvos; cobertura pendente.'
   saved=rpc('datajud_sync_pasta',{'p_pasta_id':p['id'],'p_payload':result})
   report['checked']+=1;report['inserted']+=saved['inserted']
   if result['found']:report['found']+=1
   elif result['complete']:report['not_found']+=1
   if not result['complete']:
    report['partial']+=1;report['errors'].append({'pasta_id':p['id'],'reason':'Cobertura parcial do DataJud; consulta pendente.','type':'PartialResponse','http_status':200})
  except Exception as e:
   status=getattr(e,'status',None)
   reason='DataJud sobrecarregado; dados anteriores preservados.' if getattr(e,'kind',None)=='overloaded' else 'Limite do DataJud (429).' if status==429 else 'Consulta indisponível; dados preservados.'
   report['errors'].append({'pasta_id':p['id'],'reason':reason,'type':type(e).__name__,'http_status':status})
   try:rpc('datajud_sync_pasta',{'p_pasta_id':p['id'],'p_payload':{'numeroFormatado':p['numero'],'status':'error','message':reason}})
   except Exception:pass
   # Stop on rate limit/outage instead of hammering CNJ or reporting false 404s.
   if status in [401,403,429,500,502,503,504] or isinstance(e,(TimeoutError,urllib.error.URLError)):break
  time.sleep(0.2)
 report['complete']=report['checked']==len(pastas) and not report['errors'] and not limit
 report['finished_at']=dt.datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat()
 tmp=report_path.with_suffix('.tmp');tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2));tmp.replace(report_path)
 print(json.dumps(report,ensure_ascii=False));return report
def run(config,force=False,limit=None,check=False,numero=None):
 root=Path(config['state_dir']);root.mkdir(parents=True,exist_ok=True)
 with open(root/'lock','a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  return _run(config,force,limit,check,numero)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--force',action='store_true');p.add_argument('--limit',type=int);p.add_argument('--check',action='store_true');p.add_argument('--numero');args=p.parse_args()
 report=run(json.loads(Path(args.config).read_text()),args.force,args.limit,args.check,args.numero)
 if report.get('errors'):raise SystemExit(1)
