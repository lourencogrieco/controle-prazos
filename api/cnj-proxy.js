import { aplicarGuard } from './_lib/proxy-guard.js';
import { consultarDatajud, tribunalDoNumero } from './_lib/datajud.mjs';
export const config = { runtime: 'edge' };
export default async function handler(req) {
  const guard=await aplicarGuard(req,20);
  if(guard instanceof Response) return guard;
  const headers={...guard.cors,'Content-Type':'application/json','Cache-Control':'no-store'};
  const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(req.method!=='GET') return reply({error:'Método não permitido.'},405);
  const key=(process.env.DATAJUD_API_KEY||'').trim();
  if(!key) return reply({error:'Integração DataJud não configurada.'},503);
  const numero=new URL(req.url).searchParams.get('numero');
  try { tribunalDoNumero(numero); } catch(e){return reply({error:e.message},400);}
  try {
    const result=await consultarDatajud(numero,key);
    if(!result.complete && !result.found) return reply({error:'DataJud retornou uma consulta parcial. Não foi possível confirmar este processo; registros preservados.'},503);
    if(!result.found) return reply({...result,index:result.tribunal,error:'Processo ainda não localizado na base pública do DataJud. Os andamentos já salvos foram preservados.'},404);
    return reply(result);
  } catch(e) {return reply({error:e.name==='TimeoutError'?'DataJud não respondeu a tempo. Os andamentos salvos foram preservados.':e.status?e.message:'Não foi possível consultar o DataJud. Tente novamente mais tarde.'},e.status||502);}
}
