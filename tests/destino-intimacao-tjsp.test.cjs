const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('js/intimacoes.js', 'utf8');
const ctx = {URL};
vm.runInNewContext(source.slice(source.indexOf('function destinoPublicacaoTJSP'), source.indexOf('function pastaDaIntimacao')), ctx);
const processo = '7000000-00.2099.8.26.0001';
const digitos = processo.replace(/\D/g, '');
const destino = link => ctx.destinoDaIntimacao({processo, tribunal:'TJSP', link});

test('abre o documento da intimação no mesmo eproc e conserva os parâmetros da publicação', () => {
  for (const host of ['eproc1g-ef.tjsp.jus.br', 'eproc1g.tjsp.jus.br', 'eproc2g.tjsp.jus.br']) {
    const url = 'https://' + host + '/eproc/externo_controlador.php?acao=consulta_publica_documento&numProcesso=' + digitos + '&doc=exemplo';
    const link = destino(url.replaceAll('&', '&amp;'));
    assert.equal(link.url, url);
    assert.equal(link.rotulo, 'Ver documento no eproc');
  }
});

test('usa o processo quando a publicação identifica o destino e o mesmo CNJ', () => {
  const eproc = 'https://eproc1g.tjsp.jus.br/eproc/controlador.php?acao=processo_selecionar&num_processo=' + digitos;
  const esaj = 'https://esaj.tjsp.jus.br/cpopg/search.do?dadosConsulta.valorConsulta=' + processo;
  assert.equal(destino(eproc).rotulo, 'Ver processo no eproc');
  assert.equal(destino(esaj).url, esaj);
  assert.equal(destino(esaj).rotulo, 'Ver processo no e-SAJ');
});

test('sem destino inequívoco não oferece atalho para outro processo, portal ou pauta', () => {
  const url = 'https://eproc1g.tjsp.jus.br/eproc/externo_controlador.php?acao=consulta_publica_documento&numProcesso=' + digitos;
  for (const link of [null, '', 'https://www.dje.tjsp.jus.br', url.replace(digitos, '9'.repeat(20)),
    url.replace('consulta_publica_documento','consulta_publica_pauta'),url.replace('https:', 'http:'),
    url.replace('.jus.br/', '.jus.br.example.invalid/'), 'https://esaj.tjsp.jus.br/cpopg/search.do']) {
    assert.equal(destino(link), null);
  }
});

test('o atalho federal segue a publicação da região correta e nunca aponta outra região ou pesquisa de acórdãos', () => {
  const link = 'https://pje1g.trf3.jus.br/pje/ConsultaPublica/DetalheProcessoConsultaPublica/documentoExemplo';
  assert.equal(ctx.destinoDaIntimacao({tribunal:'TRF3', processo, link}).url, link);
  assert.equal(ctx.destinoDaIntimacao({tribunal:'TRF3', processo, link}).rotulo, 'Ver publicação');
  for (const invalido of [undefined, link.replace('trf3','trf1'), link.replace('jus.br','jus.br.example.invalid')])
    assert.equal(ctx.destinoDaIntimacao({tribunal:'TRF3', processo, link:invalido}),null);
  assert.equal(ctx.destinoDaIntimacao({tribunal:'STJ', processo}),null);
  assert.equal(ctx.destinoDaIntimacao({tribunal:'STJ', processo, link:'https://processo.stj.jus.br/SCON/pesquisar.jsp'}),null);
});
