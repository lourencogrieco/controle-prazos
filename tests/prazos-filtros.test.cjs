const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const filters=fs.readFileSync('js/ng-prazos/filtros.js','utf8');
function helpers(){const ctx={};vm.createContext(ctx);vm.runInContext(filters,ctx);return ctx;}

test('dia e semana incluem limites, domingo e virada de mês/ano sem alterar datas',()=>{
  const c=helpers();
  const week=c.intervaloFiltroPrazos('atual','','2026-12-07');
  assert.equal(week.inicio,'2026-12-07');assert.equal(week.fim,'2026-12-13');
  for(const d of ['2026-12-07','2026-12-13'])assert.equal(c.dataNoFiltroPrazos(d,week),true);
  assert.equal(c.dataNoFiltroPrazos('2026-12-14',week),false);
  assert.equal(c.intervaloFiltroPrazos('atual','','2027-01-01').inicio,'2026-12-28');
  assert.equal(c.intervaloFiltroPrazos('mes-anterior','','2027-01-01').inicio,'2026-12-01');
  assert.equal(c.intervaloFiltroPrazos('mes','','2024-02-12').fim,'2024-02-29');
  assert.equal(c.dataNoFiltroPrazos('2026-12-09',c.intervaloFiltroPrazos('dia','2026-12-09','2026-12-07')),true);
  assert.equal(c.intervaloFiltroPrazos('dia','2026-02-30','2026-12-07'),null);
  assert.equal(c.dataNoFiltroPrazos('2026-12-07',c.intervaloFiltroPrazos('dia','','2026-12-07')),false);
});

const {setup}=require('./helpers/prazos-fixture.cjs');

test('abre em hoje/meus prazos para fundador e sócios, com contadores coerentes',async()=>{
  for(const user of ['lourenco','lucca','jeronimo']) {
    const s=await setup(user);
    assert.equal(s.el('#ngp-week').value,'hoje');assert.equal(s.el('#ngp-lawyer').value,'meu');
    assert.match(s.el('#ngp-rows').innerHTML,/Prazo próprio hoje/);assert.doesNotMatch(s.el('#ngp-rows').innerHTML,/Outro responsável|outro dia|Concluído hoje/);
    assert.equal(s.el('#ngp-open').textContent,1);assert.equal(s.el('#ngp-done').textContent,1);
    assert.equal(JSON.stringify(s.data),s.before);assert.equal(s.requests.length,1);
  }
});

test('dia/semana e todos/responsável combinam, reiniciam página e preservam filtro na atualização',async()=>{
  const s=await setup();
  s.change('#ngp-lawyer','');assert.equal(s.el('#ngp-open').textContent,2);
  s.change('#ngp-lawyer','lucca');assert.match(s.el('#ngp-rows').innerHTML,/Outro responsável hoje/);assert.equal(s.el('#ngp-done').textContent,0);
  s.change('#ngp-lawyer','meu');s.change('#ngp-week','dia');s.change('#ngp-day','2026-12-09');
  assert.equal(s.el('#ngp-day').hidden,false);assert.equal(s.el('#ngp-open').textContent,12);assert.equal(s.el('#ngp-page').textContent,'1 de 2');
  await s.el('ng-prazos-preview').events.click({target:{closest:()=>({disabled:false,hasAttribute:()=>false,dataset:{page:'next'}})}});
  assert.equal(s.el('#ngp-page').textContent,'2 de 2');
  s.change('#ngp-day','2026-12-10');assert.equal(s.el('#ngp-open').textContent,0);assert.equal(s.el('#ngp-page').textContent,'1 de 1');
  s.change('#ngp-week','atual');assert.equal(s.el('#ngp-day').hidden,true);assert.equal(s.el('#ngp-open').textContent,13);
  await s.timers[0]();await s.settle();assert.equal(s.el('#ngp-week').value,'atual');assert.equal(s.el('#ngp-lawyer').value,'meu');
  assert.equal(JSON.stringify(s.data),s.before);assert.ok(s.requests.every(r=>r.method==='GET'));
});

test('Hoje acompanha a virada do dia no fuso de São Paulo durante a sessão',async()=>{
  const s=await setup();s.midnight();await s.timers[0]();await s.settle();
  assert.match(s.el('#period-label').textContent,/08\/12\/2026/);assert.equal(s.el('#ngp-open').textContent,0);
});

test('solicitação nativa aparece uma vez para ambos os responsáveis, com observação completa e sem cópia ou envio', async()=>{
  const s=await setup('lucca');
  const native={id:'fixture-native',cliente:'Cliente de exemplo',tipoPrazo:'Manifestação',prazoFatal:'2026-12-15',responsavel:'José Jerônimo Nogueira de Lima; Lucca Blois',status:'Pendente',descricao:'Observação completa\n<script>não executar</script>',processo:'0000000-00.2026.8.26.0000'};
  s.ctx.state={prazos:[native],usuarios:[]};
  const before=JSON.stringify(s.ctx.state);
  s.change('#ngp-week','proxima');
  assert.equal(s.el('#ngp-open').textContent,1);
  assert.match(s.el('#ngp-rows').innerHTML,/Cliente de exemplo/);
  s.change('#ngp-lawyer','jeronimo');assert.equal(s.el('#ngp-open').textContent,1);
  s.change('#ngp-lawyer','lourenco');assert.equal(s.el('#ngp-open').textContent,0);
  s.change('#ngp-lawyer','');assert.equal(s.el('#ngp-open').textContent,1);
  assert.equal(s.ctx.window.NGPrazos.open('native:fixture-native'),true);
  assert.match(s.el('#ngp-detail').innerHTML,/Observação completa\n&lt;script&gt;/);
  assert.doesNotMatch(s.el('#ngp-detail').innerHTML,/<form|<script>/);
  assert.match(s.el('#ngp-detail').innerHTML,/data-edit-native="fixture-native"/);
  native.descricao='Observação atualizada';s.ctx.window.NGPrazos.refreshNative();
  assert.match(s.el('#ngp-detail').innerHTML,/Observação atualizada/);
  native.descricao=JSON.parse(before).prazos[0].descricao;
  assert.equal(JSON.stringify(s.ctx.state),before);
  assert.ok(s.requests.every(r=>r.method==='GET'));
  assert.equal(s.requests.length,1,'Não consulta histórico de outro armazenamento nem duplica o prazo');
});

test('projeção preserva atos distintos e só suprime vínculo explícito com o registro nativo',()=>{
  const c=helpers();const p={id:'native-example',prazoFatal:'2026-12-07',status:'Pendente',responsavel:'Lucca Blois',tipoPrazo:'Revisar'};
  assert.equal(c.prazosNativosParaConsulta([p],[],[{id:'other',due:p.prazoFatal,title:p.tipoPrazo}]).length,1);
  assert.equal(c.prazosNativosParaConsulta([p],[],[{id:'other',source_id:'native:native-example'}]).length,0);
  assert.equal(c.prazosNativosParaConsulta([{...p,status:'Cancelado'}]).length,0);
});

test('atalho do painel leva a hoje e ao escopo solicitado sem gravar',async()=>{
  const s=await setup();s.change('#ngp-week','proxima');s.change('#ngp-lawyer','jeronimo');
  assert.equal(s.ctx.window.NGPrazos.showToday(true),true);
  assert.equal(s.el('#ngp-week').value,'hoje');assert.equal(s.el('#ngp-lawyer').value,'');
  assert.equal(s.el('#ngp-open').textContent,2);
  s.ctx.window.NGPrazos.showToday(false);assert.equal(s.el('#ngp-lawyer').value,'meu');assert.equal(s.el('#ngp-open').textContent,1);
  assert.equal(s.requests.length,1);assert.equal(JSON.stringify(s.data),s.before);
});

test('vínculo por CNJ identifica cliente, respeita a pasta explícita e preserva atos distintos', () => {
  const c=helpers();
  const cnj='0000001-00.2026.8.26.0000', recurso='0000002-00.2026.8.26.0000';
  const pastas=[{id:'A', cliente:'Exemplo A', processo:cnj, processosVinculados:[{numero:recurso}]},
    {id:'B', cliente:'Exemplo B', processo:'0000003-00.2026.8.26.0000'}];
  const prazos=[{id:'1',cnj},{id:'2',cnj:cnj.replace(/\D/g,'')},{id:'3',cnj:recurso},
    {id:'4',cnj,folder_id:'B',client:'Cliente conferido'},{id:'5',cnj:''}];
  const antes=JSON.stringify(prazos);
  const rows=c.prazosComPastaParaConsulta(prazos,pastas);
  assert.deepEqual(Array.from(rows,r=>r.folder_id),['A','A','A','B',undefined]);
  assert.deepEqual(Array.from(rows,r=>r.client),['Exemplo A','Exemplo A','Exemplo A','Cliente conferido',undefined]);
  const ambiguo=c.prazosComPastaParaConsulta(prazos,[...pastas,{id:'C',processo:cnj}]);
  assert.equal(ambiguo[0].folder_id,undefined);
  assert.equal(JSON.stringify(prazos),antes);
});

test('os cartões abrem a lista contada sem perder dia, busca ou responsável', async () => {
  const s = await setup();
  s.change('#ngp-week', 'atual');
  s.change('#ngp-lawyer', '');
  s.el('#ngp-search').value = 'hoje';
  s.el('#ngp-search').events.input();
  for (const [view, counter] of [['concluidos', '#ngp-done'], ['iniciais', '#ngp-distributed'], ['prazos', '#ngp-open']]) {
    const count = s.el(counter).textContent;
    await s.el('ng-prazos-preview').events.click({target:{closest:()=>({dataset:{view},hasAttribute:()=>false})}});
    assert.equal(s.el('#ngp-count').textContent, count + (count === 1 ? ' registro' : ' registros'));
    assert.equal(s.el('#ngp-week').value, 'atual');
    assert.equal(s.el('#ngp-lawyer').value, '');
    assert.equal(s.el('#ngp-search').value, 'hoje');
  }
  assert.ok(s.requests.every(r => r.method === 'GET'));
});

test('lista apresenta pasta, partes e datas, inclusive em buscas por pasta ou parte contrária', async () => {
  const cnj = '0000001-00.2026.8.26.0000';
  const s = await setup('lucca', {taskOverrides:{cnj, final_due:'2026-12-11'}});
  s.ctx.state = {prazos:[], usuarios:[], pastas:[{id:'p1', numero:'10/2026-9', processo:cnj,
    cliente:'Parte exemplo', parteContraria:'Município <exemplo>'}]};
  for (const termo of ['10/2026-9', 'município']) {
    s.el('#ngp-search').value = termo;
    s.el('#ngp-search').events.input();
    const lista = s.el('#ngp-rows').innerHTML;
    assert.equal(s.el('#ngp-open').textContent, 1);
    assert.match(lista, /data-folder="10\/2026-9"/);
    assert.ok(lista.includes(cnj));
    assert.match(lista, /Parte exemplo/);
    assert.match(lista, /Município &lt;exemplo&gt;/);
    assert.match(lista, /07\/12\/2026/);
    assert.match(lista, /11\/12\/2026/);
    assert.match(lista, /data-open="own"/);
  }
  assert.ok(s.requests.every(r => r.method === 'GET'));
});

test('atalho do radar mostra só datas anteriores a hoje e preserva o responsável',async()=>{
  const s=await setup();
  s.midnight();
  assert.equal(s.ctx.window.NGPrazos.showPeriod('anteriores',false),true);
  assert.equal(s.el('#ngp-week').value,'anteriores');
  assert.equal(s.el('#ngp-open').textContent,1);
  assert.match(s.el('#ngp-rows').innerHTML,/Prazo próprio hoje/);
  s.ctx.window.NGPrazos.showPeriod('anteriores',true);
  assert.equal(s.el('#ngp-open').textContent,2);
  assert.equal(JSON.stringify(s.data),s.before);
});

test('pasta exibe espelho uma vez e preserva outro ato do mesmo processo e cancelados',()=>{
  const c=helpers(), body={}, count={};
  const rows=['vinculado','distinto','cancelado'].map(id=>({id,pastaId:'teste',tipoPrazo:id,status:id==='cancelado'?'Cancelado':'Pendente'}));
  Object.assign(c,{state:{currentPastaId:'teste',prazos:rows},atividadePertenceAPasta:(p,id)=>p.pastaId===id,
    window:{NGPrazos:{getDashboard:()=>({lawyers:{},tasks:[{id:'integrado',source_id:'native:vinculado',folder_id:'teste',title:'Espelho',due:'2026-12-09',final_due:'2026-12-16',responsibleLabel:'Pessoa A e Pessoa B'}]})}},
    document:{getElementById:id=>id==='ptabPrazosCount'?count:body},escHtml:String,escAttr:String,formatDate:String,
    diasRestantesHtml:String,rowClassPrazo:String,avatarGroup:String,statusClass:String,podeEditarRegistro:()=>false});
  const source=fs.readFileSync('js/pastas.js','utf8');
  vm.runInContext(source.slice(source.indexOf('function prazosDaPasta('),source.indexOf('function renderSolicitacoesNaPasta()')),c);
  c.renderPrazosNaPasta();
  assert.equal(count.textContent,'3 prazo(s)');
  assert.match(body.innerHTML, /2026-12-09<\/td><td>2026-12-16<\/td><td>2026-12-16/);
  assert.match(body.innerHTML, /Pessoa A e Pessoa B/);
  assert.match(body.innerHTML,/Espelho/);assert.match(body.innerHTML,/distinto/);
  assert.match(body.innerHTML,/cancelado/);assert.doesNotMatch(body.innerHTML,/vinculado/);
});

test('consulta lenta anterior não reabre no painel uma baixa mais recente',async()=>{
  const s=await setup();
  const resolvers=[];
  s.ctx.fetch=()=>new Promise(resolve=>resolvers.push(resolve));
  s.timers[0]();s.timers[0]();await s.settle();
  assert.equal(resolvers.length,1,'o temporizador não descarta uma consulta ainda em curso');
  // Uma atualização explícita após uma alteração deve continuar tendo prioridade.
  const atualizacao=s.ctx.window.NGPrazos.atualizarDistribuicoes();await s.settle();
  assert.equal(resolvers.length,2);
  const novo=structuredClone(s.data);novo.tasks[0].phase='Concluído';
  resolvers[1]({ok:true,json:async()=>novo});await atualizacao;await s.settle();
  resolvers[0]({ok:true,json:async()=>s.data});await s.settle();
  assert.equal(s.el('#ngp-open').textContent,0);
  assert.equal(s.el('#ngp-done').textContent,2);
});

test('distribuição de hoje abre a pasta pelo CNJ e omite o atalho se houver ambiguidade', async () => {
  const s = await setup();
  const cnj = '0000001-00.2026.8.26.0000';
  s.data.distributions.push({id:'inicial', cnj, client:'Cliente exemplo', lawyer:'lourenco', filed_on:'2026-12-07'});
  s.ctx.state = {prazos:[], usuarios:[], pastas:[{id:'p1', numero:'10/2026-1', processo:cnj}]};
  s.timers[0]();
  await s.settle();
  const click = dataset => s.el('ng-prazos-preview').events.click({target:{closest:()=>({dataset,hasAttribute:()=>false})}});
  await click({view:'iniciais'});
  assert.equal(s.el('#ngp-distributed').textContent, 1);
  assert.match(s.el('#ngp-rows').innerHTML, /data-open="inicial"/);
  await click({open:'inicial'});
  assert.match(s.el('#ngp-detail').innerHTML, /data-folder="10\/2026-1" data-folder-id="p1"/);
  s.ctx.state.pastas.push({id:'p2', numero:'10/2026-2', processo:cnj});
  await click({open:'inicial'});
  assert.doesNotMatch(s.el('#ngp-detail').innerHTML, /data-folder=/);
});
