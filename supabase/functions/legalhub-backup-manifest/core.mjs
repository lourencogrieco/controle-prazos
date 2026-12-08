const OFFICE='12311f74-21af-4a72-9b60-6a06399e7f87';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
export async function authorize(supplied,expected){
 if(!expected || expected.length<40 || !supplied || supplied.length>200)return false;
 const a=await digest(supplied),b=await digest(expected);let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0;
}
export async function handler(req,secret,client){
 const response=(s,v)=>new Response(JSON.stringify(v),{status:s,headers});
 if(req.method!=='POST')return response(405,{error:'Method not allowed'});
 if(!await authorize(req.headers.get('x-legalhub-backup-key'),secret))return response(401,{error:'Unauthorized'});
 try{
  const {data,error}=await client.rpc('legalhub_backup_snapshot_text');
  if(error || typeof data!=='string')throw Error('Snapshot unavailable');
  const parsed=JSON.parse(data);
  if(parsed.office!==OFFICE || !Array.isArray(parsed.storage_objects))throw Error('Invalid snapshot scope');
  const objects=parsed.storage_objects;
  if(objects.some(o=>o.bucket_id!=='documentos'||!o.name.startsWith(OFFICE+'/')))throw Error('Invalid object scope');
  const files=[];
  for(let start=0;start<objects.length;start+=100){
   const paths=objects.slice(start,start+100).map(o=>o.name);
   const signed=await client.storage.from('documentos').createSignedUrls(paths,600);
   if(signed.error || signed.data?.length!==paths.length)throw Error('Object signing failed');
   for(let i=0;i<paths.length;i++){
    const f=signed.data[i];if(f.error || !f.signedUrl || f.path!==paths[i])throw Error('Missing signed object');
    files.push({bucket:'documentos',path:paths[i],url:f.signedUrl});
   }
  }
  return response(200,{snapshot:data,files});
 }catch{return response(503,{error:'Backup snapshot unavailable; no successful backup was recorded'});}
}
