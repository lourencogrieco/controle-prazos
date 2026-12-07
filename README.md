# Legal Hub · NG Advogados

Aplicação jurídica existente, em HTML/CSS e JavaScript, com Supabase e APIs na Vercel. O controle integrado de prazos utiliza também o backend já instalado na VPS do escritório.

- [Mapa do código e dependências](docs/ARQUITETURA.md)
- [Como localizar e verificar um erro](docs/MANUTENCAO.md)
- [Revisão e etapas concluídas em 07/12/2026](docs/REVISAO-2026-12-07.md)
- [Coleta DataJud/DJEN](ops/datajud/README.md)
- [Proteção de duplicidades com o Claudinho](ops/ng-prazos/README.md)

## Verificação local

Na raiz do repositório:

```sh
node scripts/check.mjs
```

A checagem verifica sintaxe, arquivos incluídos na página, ordem dos módulos, estrutura dos prazos, navegação, apresentação dos andamentos, tratamento de falhas e contratos das APIs. Os testes usam fixtures e não acessam o banco de produção nem enviam, publicam ou protocolam nada. Requer Node.js e Python 3 disponíveis no ambiente; não instala dependências.

## Organização atual

- `index.html`: estrutura das telas, modais e sequência dos scripts.
- `style.css` e `ng-prazos.css`: apresentação.
- `js/`: módulos do navegador por área; a inicialização fica por último em `js/bootstrap.js`.
- `js/pastas/lista.js`: busca e paginação; cadastro e detalhe permanecem em `js/pastas.js`.
- `js/configuracoes/`: cadastros, clientes, tema e modelos; equipe/perfis e auditoria permanecem em `js/configuracoes.js`.
- `js/financeiro/`: parcelas, cobranças, contas, despesas/baixas e relatórios; apresentação e filtros permanecem em `js/financeiro.js`.
- `js/andamentos/datajud.js`: consulta, persistência e status do DataJud, separados da apresentação da pasta.
- `js/ng-prazos/template.js`: estrutura visual do controle integrado de prazos.
- `js/ng-prazos.js`: controlador dessa tela, com filtros, formulários, interação e acesso ao backend.
- `api/`: endpoints publicados na Vercel.
- `supabase/`: funções e histórico de migrações; não reaplicar migrações como teste de organização.
- `ops/`: coletores e instruções dos componentes na VPS. Publicar o site não atualiza automaticamente esses serviços.
- `tests/` e `scripts/`: testes e verificação local.

O antigo arquivo `script.js`, citado em documentos históricos, não integra a aplicação atual. O documento `README_sistema_controle_prazos.md` e partes da auditoria em `CLAUDE.md` registram fases anteriores; o mapa acima descreve o código atual.

Melhorias de experiência solicitadas para a próxima etapa: [baixa e filtros dos prazos](docs/AJUSTES-POS-REVISAO.md).

## Limites importantes

A chave **publicável** do Supabase no navegador é configuração pública. Credenciais privadas ficam fora do repositório. A autorização e o isolamento dos dados devem ser conferidos nas políticas e nos serviços correspondentes.

Organização de frontend não autoriza criar dados de teste no escritório, alterar calendários, recalcular prazos, migrar bancos, mudar agentes ou ativar envios. Prazos históricos do Legal Hub e o controle integrado têm origens distintas; não somar ou copiar suas tabelas para tentar conciliá-los.
