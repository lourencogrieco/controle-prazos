// Source: public CNJ/DataJud API. Metadata is not the text of a judicial notice.
const estados=['','tjac','tjal','tjap','tjam','tjba','tjce','tjdft','tjes','tjgo','tjma','tjmt','tjms','tjmg','tjpa','tjpb','tjpr','tjpe','tjpi','tjrj','tjrn','tjrs','tjro','tjrr','tjsc','tjse','tjsp','tjto'];
export function tribunalDoNumero(numero) {
  const d=String(numero||'').replace(/\D/g,'');
  if(d.length!==20) throw new Error('Informe um número CNJ com 20 dígitos.');
  const j=d[13],tt=Number(d.slice(14,16)); let tribunal;
  if(j==='8') tribunal=estados[tt];
  else if(j==='4' && tt>=1 && tt<=6) tribunal='trf'+tt;
  else if(j==='5' && tt>=1 && tt<=24) tribunal='trt'+tt;
  else if(j==='3') tribunal='stj';
  if(!tribunal) throw new Error('Tribunal ainda não suportado pela integração DataJud.');
  return {digits:d,index:'api_publica_'+tribunal};
}
export function normalizarDatajud(data, numero, {allowPartial=false}={}) {
  const {digits,index}=tribunalDoNumero(numero);
  const complete=!(data?.timed_out || data?._shards?.failed);
  if(!complete && !allowPartial) throw new Error('Consulta DataJud incompleta.');
  if(!data?.hits || !Array.isArray(data.hits.hits)) throw new Error('Resposta inválida do DataJud.');
  const hits=data.hits.hits.filter(h=>String(h._source?.numeroProcesso||'').replace(/\D/g,'')===digits);
  const seen=new Set(),movimentos=[];
  for(const h of hits){
    const src=h._source,raw=String(src.grau||'').toUpperCase();
    const grau=['G2','TR','SEGUNDO_GRAU'].includes(raw)?'G2':['SUP','SUPERIOR'].includes(raw)?'SUP':'G1';
    for(const m of src.movimentos||[]){
      // Missing/invalid timestamp cannot form a stable, unique saved movement.
      if(!m.dataHora || !Number.isFinite(Date.parse(m.dataHora))) continue;
      const dataHora=new Date(m.dataHora).toISOString(),codigo=Number.isInteger(Number(m.codigo)) && m.codigo!=null ?Number(m.codigo):null;
      const nome=String(m.nome||'Movimento sem descrição');
      const key=JSON.stringify([dataHora,codigo??nome]);
      if(seen.has(key)) continue;seen.add(key);
      movimentos.push({dataHora,codigo,nome,grau,complemento:(m.complementosTabelados||[]).map(c=>c.descricao||c.nome||'').filter(Boolean).join('; ')||null,isIntimacao:/intima[çc]|publica[çc][aã]o.*di[aá]rio/i.test(nome)});
    }
  }
  movimentos.sort((a,b)=>b.dataHora.localeCompare(a.dataHora));
  return {movimentos,tribunal:index,numeroFormatado:digits,found:hits.length>0,complete,fonte:'CNJ/DataJud'};
}
export async function consultarDatajud(numero,key,fetcher=fetch){
  const {digits,index}=tribunalDoNumero(numero);
  const res=await fetcher(`https://api-publica.datajud.cnj.jus.br/${index}/_search`,{method:'POST',headers:{Authorization:`APIKey ${key}`,'Content-Type':'application/json'},body:JSON.stringify({size:100,track_total_hits:true,_source:['numeroProcesso','grau','movimentos','tribunal'],query:{bool:{filter:[{term:{numeroProcesso:digits}}]}}}),signal:AbortSignal.timeout(25000)});
  if(!res.ok){
    let detail;try{detail=await res.json();}catch{detail={};}
    const overloaded=JSON.stringify(detail).includes('es_rejected_execution_exception');
    const e=new Error(overloaded?'DataJud sobrecarregado. Os andamentos já salvos foram preservados.':res.status===429?'DataJud limitou as consultas. A coleta será tentada novamente.':`DataJud indisponível (HTTP ${res.status}). Os registros anteriores foram preservados.`);
    e.status=overloaded?503:res.status===429?429:502;throw e;
  }
  const data=await res.json();
  if(data.hits?.total?.value>100) throw new Error('Resposta DataJud excedeu o limite; conferir cobertura antes de importar.');
  return normalizarDatajud(data,digits,{allowPartial:true});
}
