const assert=require('node:assert/strict');
const testarPasta=require('./pasta-laboratorio.cjs');
testarPasta(()=>{
  window.pedidos=[];
  window.supabase={createClient:()=>({
    async rpc(nome,args){
      if(nome!=='eproc_solicitacao') throw Error(nome);
      if(args.p_pedir) pedidos.push(args.p_pasta);
      return {data:{total:1,pendentes:args.p_pedir?1:0,ok:1}};
    },
  })};
},async page=>{
  await page.evaluate(()=>{
    state.pastas[0].processo='6000001-01.2099.8.26.0100';
    abrirTeste('A','andamentos');
    prepararEproc('A');
  });
  const botao=page.locator('#btnSyncEproc');
  await botao.click({timeout:4000});
  assert.equal(await botao.isDisabled(),true);
  assert.deepEqual(await page.evaluate(()=>pedidos),['A']);
  await page.evaluate(()=>{
    consultarMovimentosDaPasta=async(e,p)=>({data:[{nome:'Ato de teste',empresa_id:e,pasta_id:p}]});
    montarAndamentosComIntimacoesVinculadas=rows=>rows;
    renderAndamentosNasInstancias=()=>{};
    return conferirEproc(painelEproc,false);
  });
  assert.equal(await page.evaluate(()=>state.andamentosCNJ[0].pasta_id),'A');
  assert.equal(await botao.isEnabled(),true);
  await page.evaluate(()=>{state.currentPastaId='B';prepararEproc('B')});
  assert.equal(await botao.isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>pedidos),['A']);
}).then(()=>console.log('OK eproc manual na pasta, conclusão, escopo e bloqueio de clique duplo'));
