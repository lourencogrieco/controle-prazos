// Na raiz do projeto, com Playwright e Chrome locais. Nenhuma requisição sai do laboratório.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    const erros = [];
    page.on('pageerror', e => erros.push(e.message));
    const html = fs.readFileSync('index.html', 'utf8');
    const scripts = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1]).filter(f => f !== 'js/bootstrap.js');
    await page.route('**/*', r => r.request().url() === 'https://legalhub.test/'
      ? r.fulfill({contentType:'text/html', body: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')}) : r.abort());
    await page.goto('https://legalhub.test/');
    await page.evaluate(() => {
      window.base = Array.from({length: 505}, (_, i) => ({
        id:String(i).padStart(6,'0'), empresa_id:'alfa', pasta_id:'A', ocorrido_em:'2026-02-02T13:30:00',
        cliente:'Clínica Fictícia', tipo:'Reunião', assunto:'Análise ' + i, duracao_minutos:40
      }));
      base.push({...base[0], id:'extra', tipo:'Outro', assunto:'Excluído do filtro'});
      window.supabase = {createClient() {return {from(table) {
        if (table !== 'atendimentos_pasta') throw Error('Tabela inesperada '+table);
        const filtros = {};
        let ultimo = null;
        let limite = Infinity;
        const consulta = {
          select(){return this;}, order(){return this;}, eq(k,v){filtros[k]=v;return this;},
          gt(k,v){ultimo=v;return this;}, limit(n){limite=n;return this;},
          async insert(dados) {
            if (base.some(r => r.id === dados.id)) return {error:{code:'23505'}};
            base.push({...dados});
            if (window.perderResposta) { window.perderResposta=false; throw Error('Resposta perdida'); }
            return {error:null};
          },
          linhas(){return base.filter(r => Object.entries(filtros).every(([k,v])=>r[k]===v) &&
            (!ultimo || r.id>ultimo)).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,limite);},
          async maybeSingle(){return {data:this.linhas()[0]};},
          async then(resolve,reject) {
            try {
              if (window.falhaLeitura) return resolve({error:{message:'Indisponível'}});
              if (window.atrasarA && filtros.pasta_id==='A') {
                window.atrasarA=false;
                await new Promise(r => {window.liberarA=r;});
              }
              resolve({data:this.linhas()});
            } catch (erro) {reject(erro);}
          }
        };
        return consulta;
      }}}};
    });
    for (const f of scripts) await page.addScriptTag({path:f});
    await page.evaluate(() => {
      Object.assign(state, {empresaId:'alfa', user:{id:'usuario'}, meuPerfil:{perfil:'advogado', nome:'Pessoa de teste'},
        pastas:['A','B'].map(id=>({id,numero:'10/2099-1',cliente:'Clínica Fictícia', status:'ativo'}))});
      carregarAndamentosCNJ = () => {};
      window.entrarAtendimento = id => {
        navegarPara('pastas'); abrirPasta('', id);
        document.querySelector('[data-ptab=atendimento]').click();
      };
      entrarAtendimento('A');
    });
    await page.waitForFunction(()=>atTotal.textContent==='1–10 de 506');
    await page.evaluate(()=>{
      atFiltrar.click(); atFiltroTipo.value='Reunião'; atFiltroTipo.dispatchEvent(new Event('change'));
      atDe.value='2026-02-02'; atAte.value='2026-02-02'; atAte.dispatchEvent(new Event('change'));
      atBusca.value='analise'; atBusca.dispatchEvent(new Event('input')); atProxima.click();
    });
    assert.equal(await page.locator('#atTotal').textContent(),'11–20 de 505');
    const download = page.waitForEvent('download');
    await page.evaluate(()=>atExportar.click());
    const arquivo = await download;
    const csv = fs.readFileSync(await arquivo.path(),'utf8');
    assert.equal(csv.trim().split('\n').length,506);
    assert.match(csv,/"Análise 504"/);
    assert.doesNotMatch(csv,/Excluído/);
    await page.evaluate(()=>{
      atAte.value='2026-02-01'; atAte.dispatchEvent(new Event('change'));
      if (!atExportar.disabled) throw Error('Período inválido foi exportado');
      window.atrasarA=true; AtendimentoPasta.abrir();
    });
    await page.waitForFunction(()=>typeof window.liberarA==='function');
    await page.evaluate(()=>{entrarAtendimento('B'); window.liberarA();});
    await page.waitForFunction(()=>atLinhas.textContent.includes('Nenhum atendimento cadastrado'));
    await page.evaluate(()=>{
      atNovo.click();
      const f=atFormulario;
      if(f.elements.cliente.value !== 'CLÍNICA FICTÍCIA') throw Error('Cliente da pasta não preenchido');
      f.elements.assunto.value='Retorno fictício <b>';
      f.elements.ocorrido_em.value='2026-02-03T16:00'; f.elements.tipo.value='Telefone';
      f.elements.duracao_minutos.value='35'; window.perderResposta=true;
      f.requestSubmit(); f.requestSubmit();
    });
    await page.waitForFunction(()=>document.querySelector('.toast--error') && !atFormulario.querySelector('fieldset').disabled);
    await page.evaluate(()=>atFormulario.requestSubmit());
    await page.waitForFunction(()=>atCadastro.hidden && atTotal.textContent==='1–1 de 1');
    assert.match(await page.locator('#atLinhas').textContent(), /03\/02\/2026 16:00.*Retorno fictício <b>.*35 min/);
    assert.equal(await page.locator('#atLinhas b').count(),0);
    assert.equal(await page.evaluate(()=>base.filter(r=>r.pasta_id==='B').length),1);
    await page.evaluate(()=>{window.falhaLeitura=true; AtendimentoPasta.abrir();});
    await page.waitForFunction(()=>!atRecarregar.hidden && atExportar.disabled);
    await page.evaluate(()=>{window.falhaLeitura=false; atRecarregar.click();});
    await page.waitForFunction(()=>!atExportar.disabled);
    await page.evaluate(()=>{state.meuPerfil.perfil='estagiario'; entrarAtendimento('A');});
    await page.waitForFunction(()=>atTotal.textContent==='1–10 de 506');
    assert.equal(await page.locator('#atNovo').isHidden(),true);
    assert.deepEqual(erros, []);
    console.log('Cadastro, repetição após resposta perdida, isolamento, filtros e CSV de 505 atendimentos aprovados.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
