// Native Legal Hub view of the existing office deadlines engine.
// Authentication/tenant/role checks happen again at the fixed upstream.
export const config = { runtime: 'edge' };
const READ = /^(state|originals\/[a-f0-9]{32}|history\/[a-f0-9]{32})$/;
const WRITE = new Set(['tasks/update','tasks/create','tasks/manual','tasks/resolve','agenda/review','distributions','filings','publications/link','sync']);
export default async function handler(req) {
  const headers = {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const fail=(status,error)=>new Response(JSON.stringify({error}),{status,headers});
  const url=new URL(req.url), path=url.searchParams.get('path') || '';
  const origin=req.headers.get('origin');
  if(origin && origin!==url.origin) return fail(403,'Origem inválida.');
  if(!['GET','POST'].includes(req.method)) return fail(405,'Método inválido.');
  if((req.method==='GET'&&!READ.test(path)) || (req.method==='POST'&&!WRITE.has(path))) return fail(404,'Operação não disponível.');
  const authorization=req.headers.get('authorization') || '';
  if(!authorization.startsWith('Bearer ') || authorization.length>12007) return fail(401,'Entre no Legal Hub para continuar.');
  let body;
  if(req.method==='POST') {
    if(!(req.headers.get('content-type') || '').startsWith('application/json')) return fail(400,'Formato inválido.');
    body=await req.text();
    if(new TextEncoder().encode(body).length>65536) return fail(413,'Conteúdo muito grande.');
  }
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),55000);
  try {
    const response=await fetch('https://prazos.ngadvogados.com.br/api/legalhub/'+path,{
      method:req.method,headers:{Authorization:authorization,'Content-Type':'application/json'},
      body,redirect:'manual',signal:controller.signal
    });
    if(response.status>=300 && response.status<400) return fail(502,'O controle de prazos retornou um redirecionamento inesperado.');
    if(!(response.headers.get('content-type') || '').includes('application/json')) return fail(502,'O controle de prazos está indisponível. Nenhuma alteração foi presumida.');
    return new Response(await response.text(),{status:response.status,headers});
  } catch (error) {
    // Never log request headers, token, body, or client records.
    console.error('ng-prazos upstream failure',error?.name,error?.cause?.code || '');
    return fail(503,'Não foi possível confirmar a operação. Atualize para conferir antes de repetir.');
  } finally { clearTimeout(timeout); }
}
