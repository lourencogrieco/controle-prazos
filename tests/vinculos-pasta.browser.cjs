const assert = require('node:assert/strict');
const testar = require('./pasta-laboratorio.cjs');

testar(() => {
  window.banco = {A:[],B:[]};
  window.gravacoes = 0;
  window.supabase = {createClient:()=>({from(tabela) {
    if (tabela !== 'pastas') throw Error('Tabela inesperada ' + tabela);
    let alteracao;
    const filtros = {};
    function consultar() {
      if (filtros.empresa_id !== 'teste' || !banco[filtros.id]) throw Error('Consulta sem escopo');
      return {processos_vinculados:structuredClone(banco[filtros.id])};
    }
    return {eq(k,v){filtros[k]=v;return this;},select(){return this;},update(v){alteracao=v;return this;},
      async single(){return {data:consultar()};},async maybeSingle(){
        consultar();
        if (window.falhar) {window.falhar=false;return {error:{message:'Falha simulada'}};}
        if (window.concorrente) { banco.A.push(window.concorrente);window.concorrente=null;}
        if (JSON.stringify(banco[filtros.id])!==filtros.processos_vinculados) return {data:null};
        if (Object.keys(alteracao).join()!=='processos_vinculados') throw Error('Coluna inesperada');
        banco[filtros.id]=structuredClone(alteracao.processos_vinculados);gravacoes++;
        if (window.perderResposta) {window.perderResposta=false;throw Error('Confirmação perdida');}
        return {data:consultar()};
      }};
  }})};
}, async page => {
  await page.evaluate(()=>{
    window.reabrir = id => {
      state.pastas.forEach(p=>{p.processo='1111111-11.2099.8.26.0001';p.processosVinculados=structuredClone(banco[p.id]);});
      state.andamentosCNJ = id==='A' ? [{id:'principal',pasta_id:'A',numero_processo:state.pastas[0].processo,nome:'Sentença de teste',grau:'G1'}] : [];
      carregarAndamentosCNJ=()=>renderAndamentosNasInstancias(state.andamentosCNJ);
      abrirTeste(id,'andamentos');
    };
    reabrir('A');
    window.concorrente={tipo:'Incidente',numero:'3333333-00.2099.8.26.0001',classe:'Legado simultâneo'};
  });
  const abrir = grau => page.locator('[data-vinculo-grau='+grau+']').click();
  const enviar = (tipo,classe,numero)=>page.evaluate(([t,c,n])=>{
    const f=formVinculoProcesso;f.elements.tipo.value=t;f.elements.classe.value=c;f.elements.numero.value=n;f.requestSubmit();
  },[tipo,classe,numero]);
  const fechado=()=>page.waitForFunction(()=>!modalVinculoProcesso.classList.contains('open'));
  const principal='11111111120998260001';
  for (const [grau,tipo,classe,num,corpo] of [
    ['G1','Incidente','Cumprimento fictício','22222222220998260001','incidentesDaPasta'],
    ['G2','Recurso','Recurso fictício',principal,'instancia2Body'],
    ['STJ','Recurso','Especial fictício',principal,'instanciaSTJBody'],
    ['STF','Incidente','Incidente fictício',principal,'instanciaSTFBody']
  ]) {
    await abrir(grau);
    if (grau==='G1') {
      await enviar(tipo,classe,'123');assert.match(await page.locator('#erroVinculoProcesso').textContent(),/20 dígitos/);
      await page.evaluate(()=>{window.falhar=true;});
      await enviar(tipo,classe,num);await page.waitForFunction(()=>erroVinculoProcesso.textContent.includes('Falha simulada'));
    }
    await enviar(tipo,classe,num);await fechado();
    assert.match(await page.locator('#'+corpo).textContent(),new RegExp(classe));
    await abrir(grau);await enviar(tipo,classe,num);await fechado();
    assert.equal(await page.locator('#'+corpo).getByText(classe,{exact:true}).count(),1);
  }
  await abrir('G2');await enviar('Recurso','Segundo recurso fictício',principal);await fechado();
  assert.match(await page.locator('#instancia2Body').textContent(),/Recurso fictício · Segundo recurso fictício/);
  await page.evaluate(()=>reabrir('B'));
  assert.doesNotMatch(await page.locator('#ptab-andamentos').textContent(),/fictício|simultâneo/);
  await page.evaluate(()=>reabrir('A'));
  assert.equal(await page.evaluate(()=>gravacoes),5);
  assert.equal(await page.evaluate(()=>banco.A.length),6);
  assert.equal(await page.evaluate(()=>banco.B.length),0);
  assert.match(await page.locator('#incidentesDaPasta').textContent(),/Legado simultâneo/);
  assert.match(await page.locator('#andamentosBody1').textContent(),/Sentença de teste/);
  assert.doesNotMatch(await page.locator('#instancia2Body').textContent(),/Sentença de teste/);
  const abrirInstancia = () => page.getByRole('button',{name:'+ Nova instância',exact:true}).click();
  await abrirInstancia();
  const formulario = page.getByRole('dialog',{name:'Nova instância'});
  assert.equal(await formulario.isVisible(),true,'O botão deve abrir o cadastro da pasta atual');
  const salvarInstancia = () => formulario.getByRole('button',{name:'Salvar instância'}).click();
  await formulario.getByLabel('Grau').selectOption('G2');
  await formulario.getByLabel('Órgão julgador').fill('Turma fictícia');
  await page.evaluate(()=>{window.falhar=true;});
  await salvarInstancia();
  await formulario.getByRole('alert').getByText('Falha simulada').waitFor();
  assert.equal(await page.evaluate(()=>banco.A.length),6);
  await page.evaluate(()=>{window.concorrente={tipo:'Incidente',grau:'G1',classe:'Concorrente B',numero:'9999999-99.2099.8.26.0001'};});
  await salvarInstancia();
  await formulario.waitFor({state:'hidden'});
  const grau2 = page.locator('#instanciaSection2');
  assert.match(await grau2.textContent(),/Turma fictícia/);
  assert.equal(await page.evaluate(()=>banco.A.filter(v=>v.tipo==='Instância').length),1);
  await abrirInstancia();
  await formulario.getByLabel('Grau').selectOption('G2');
  await formulario.getByLabel('Órgão julgador').fill('Turma fictícia');
  await salvarInstancia();await formulario.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>gravacoes),6);
  await page.locator('#btnVoltarPastas').click();
  await page.evaluate(()=>reabrir('B'));
  assert.doesNotMatch(await page.locator('#ptab-andamentos').textContent(),/Turma fictícia/);
  await page.evaluate(async()=>{
    state.pastas=[];
    for (const id of ['B','A']) {
      const {data}=await db.from('pastas').select('*').eq('empresa_id','teste').eq('id',id).single();
      state.pastas.push(dbParaPasta({...data,id,numero:'10/2099-1',cliente:'Cliente de teste'}));
    }
    abrirTeste('A','andamentos');
  });
  assert.match(await grau2.textContent(),/Turma fictícia/);
  assert.doesNotMatch(await page.locator('#instanciaSection1').textContent(),/Turma fictícia/);
  assert.match(await page.locator('#incidentesDaPasta').textContent(),/Concorrente B/);
  assert.equal(await page.evaluate(()=>banco.B.length),0);
  for (const grau of ['G1','STJ','STF']) {
    await abrirInstancia();
    await formulario.getByLabel('Grau').selectOption(grau);
    if (grau==='STJ') {
      await page.evaluate(()=>{window.perderResposta=true;});
      await salvarInstancia();await formulario.getByText('Confirmação perdida').waitFor();
    }
    await salvarInstancia();await formulario.waitFor({state:'hidden'});
    assert.equal(await page.locator('#cadastroInstancia'+grau).textContent(),'Instância cadastrada');
  }
  assert.deepEqual(await page.evaluate(()=>banco.A.filter(v=>v.tipo==='Instância').map(v=>v.grau).sort()),['G1','G2','STF','STJ']);
  assert.equal(await page.evaluate(()=>gravacoes),9);
  await page.evaluate(()=>{
    const cumprimento = banco.A.find(v => v.classe === 'Cumprimento fictício');
    const numero = '9876543-21.2099.8.26.0000';
    banco.A.push({tipo:'Recurso', grau:'G2', classe:'Agravo do cumprimento', numero, numeroPai:cumprimento.numero});
    reabrir('A');
    state.intimacoes = [{id:'notice-test', pastaId:'A', grau:'G2', processo:numero,
      dataPublicacao:'2099-11-23', tipoDocumento:'Despacho de teste'}];
    renderAndamentosNasInstancias(montarAndamentosComIntimacoesVinculadas(state.andamentosCNJ,'A'));
  });
  const incidente = page.locator('#instanciaCard1 #incidentesDaPasta .instancia-card').filter({
    has:page.getByText('Cumprimento fictício',{exact:true})
  });
  const agravo = incidente.locator('.instancia-card--recursal');
  assert.equal(await agravo.getByText('Agravo do cumprimento',{exact:true}).count(),1);
  await agravo.getByRole('button').click();
  assert.equal(await agravo.getByText('Despacho de teste',{exact:true}).isVisible(),true);
  assert.equal(await page.locator('#instancia2Body').getByText('Recurso fictício · Segundo recurso fictício',{exact:true}).count(),1);
  assert.equal(await page.getByText('Despacho de teste',{exact:true}).count(),1);
  await page.evaluate(()=>reabrir('B'));
  assert.equal(await page.getByText('Agravo do cumprimento',{exact:true}).count(),0);
  await page.evaluate(()=>reabrir('A'));
  assert.equal(await agravo.count(),1);
  await page.evaluate(()=>{state.meuPerfil.perfil='estagiario';});await abrir('G1');
  assert.equal(await page.locator('#modalVinculoProcesso').evaluate(e=>e.classList.contains('open')),false);
  await abrirInstancia();assert.equal(await formulario.isVisible(),false);
  console.log('Nova instância aprovada: cadastro G2, falha e reenvio, concorrência, reabertura a partir do banco e isolamento entre pastas.');
  console.log('Quatro instâncias aprovadas. Vínculos persistiram, reenvios sem duplicação, pasta B isolada e inclusão concorrente preservada.');
}).catch(e=>{console.error(e);process.exitCode=1;});
