# Como localizar e conferir um erro

## Checagem antes e depois de editar

```sh
node scripts/check.mjs
```

O comando encerra com erro na primeira etapa que falhar e informa o arquivo ou grupo responsável. Verifica sintaxe, inclusão e ordem dos módulos, IDs da página, compatibilidade da estrutura de prazos com o controlador e os testes existentes. Os testes de navegação, painel, andamentos, APIs e coletores usam fixtures; não acionam serviços de produção.

Para investigar uma área diretamente:

```sh
node --test tests/navigation.test.cjs
node --test tests/andamentos-sync.test.cjs tests/primeira-instancia.test.cjs
node --test tests/agenda-review.test.cjs tests/dashboard-integrado.test.cjs
node --test tests/module-contracts.test.cjs
node --test tests/datajud.test.mjs
node --test tests/pastas-lista.test.cjs tests/configuracoes.test.cjs
node --test tests/financeiro-modulos.test.cjs
python3 -m unittest discover -s ops/datajud -p 'test_*.py'
```

## Primeira localização

| Sintoma | Primeiros arquivos a conferir |
|---|---|
| Menu não muda a tela, ou renderiza duas vezes | `js/nav.js` e teste de navegação |
| Uma tela para de abrir após dividir arquivos | Sequência no final de `index.html` e teste de contratos dos módulos |
| Prazo/baixa aparece diferente no painel | `js/dashboard.js`, `js/ng-prazos.js`, endpoint `api/ng-prazos.js` e estado retornado pelo backend |
| Possível duplicidade DJEN/Claudinho | Backend existente na VPS; ver `ops/ng-prazos/README.md`. Não deduplicar só por CNJ |
| Andamentos parecem sumir após sincronizar | `js/andamentos/datajud.js`; distinguir gravação, recarga e falha de consulta |
| Movimentos aparecem na instância errada | Renderização e classificação em `js/andamentos.js`, origem do número/grau e dados confirmados no sistema |
| DataJud retorna 429, timeout ou resposta parcial | `api/cnj-proxy.js`, `api/_lib/datajud.mjs`, recibos do coletor e documentação em `ops/datajud/README.md` |
| Campo ou botão dos prazos desapareceu | Estrutura em `js/ng-prazos/template.js` e elementos usados em `js/ng-prazos.js` |
| Busca/paginação de pastas usa resultado antigo | `js/pastas/lista.js`; conferir sequência da consulta e empresa antes de atualizar a memória |
| Busca de clientes usa cadastro antigo | `js/configuracoes/clientes.js`; conferir guarda assíncrona da lista |
| Variável ou preenchimento de modelo | `js/configuracoes/modelos.js`; preservar conteúdo e modelo aprovado |
| Problema de série, parcela ou valor financeiro | `js/financeiro/parcelas.js` e formulário correspondente; reproduzir com fixture antes de alterar dados reais |

## Sequência de manutenção

1. Confirmar o repositório, o estado do Git e o módulo que executa o comportamento.
2. Reproduzir o problema com dados isolados e registrar o resultado esperado.
3. Alterar uma responsabilidade por vez, preservando nomes públicos e ordem de carga.
4. Executar o teste da área e depois a checagem completa.
5. Conferir o diff. Não aproveitar a tarefa para alterar permissões, credenciais, cálculos ou rotinas sem necessidade comprovada.
6. Quando a publicação estiver no escopo autorizado, confirmar a versão implantada e a navegação real, sem salvar dados de teste ou acionar envios.

## Voltar uma etapa

Cada parte desta rodada ficou em commit separado. Uma regressão deve ser corrigida ou revertida no commit correspondente, preservando o histórico e as alterações de outras pessoas. Não usar `reset --hard`, `clean` ou force push como atalho. Alterações apenas no frontend não exigem restaurar o banco.
