const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('headers restringem enquadramento, tipo de conteúdo e referências sem alterar crons',()=>{
 const v=JSON.parse(fs.readFileSync('vercel.json','utf8'));
 const h=Object.fromEntries(v.headers.find(x=>x.source==='/(.*)').headers.map(x=>[x.key,x.value]));
 assert.equal(h['X-Frame-Options'],'DENY');assert.equal(h['X-Content-Type-Options'],'nosniff');assert.equal(h['Referrer-Policy'],'no-referrer');
 assert.match(h['Content-Security-Policy'],/frame-ancestors 'none'/);
 assert.deepEqual(v.crons,[{path:'/api/pje-cron',schedule:'0 11 * * 1-5'},{path:'/api/notificar-prazos-cron',schedule:'0 10 * * 1-5'}]);
});
test('fechamento das funções internas preserva autenticação e jobs existentes',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261208150000_restringir_funcoes_internas.sql','utf8');
 assert.match(sql,/provisionar_usuario_empresa_auth[\s\S]*?from public, anon, authenticated;/);
 assert.match(sql,/limpar_intimacoes_arquivadas\(integer\) from public, anon;/);
 assert.doesNotMatch(sql,/\b(update|delete|insert|drop)\b/i);
 assert.doesNotMatch(sql,/datajud_job_pastas|datajud_sync_pasta|criar_empresa_financeiro/);
});
