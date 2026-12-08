import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

for (const job of ['pje-cron','notificar-prazos-cron']) {
  test(`${job} exige sucesso explícito do conector`, async t => {
    const src=await readFile(new URL(`../api/${job}.js`,import.meta.url),'utf8');
    const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
    process.env.CRON_SECRET='fixture';
    process.env.SUPABASE_URL='https://teste.invalid';
    t.mock.method(console,'error',()=>{});
    t.mock.method(console,'log',()=>{});
    const req={method:'GET',headers:{authorization:'Bearer fixture'}};
    const res={status(code){this.code=code;return this},json(data){this.data=data}};
    for (const [http,body,expected] of [[200,'indisponível',502],[200,'{"ok":false}',502],[502,'{"ok":true}',502],[200,'{"ok":true}',200]]) {
      t.mock.method(globalThis,'fetch',async()=>new Response(body,{status:http}));
      await handler(req,res);
      assert.equal(res.code,expected);
      assert.equal(res.data.ok,expected===200);
      t.mock.restoreAll();
    }
  });
}
