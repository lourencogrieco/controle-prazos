# Mapa do código do Legal Hub

Estado conferido em 07/12/2026. Mantida a aplicação existente; não houve troca de framework, banco ou identidade do usuário.

## Inicialização e serviços comuns

| Arquivo | Responsabilidade | Dependências principais |
|---|---|---|
| `index.html` | Telas, modais, IDs e sequência dos scripts | CSS, biblioteca Supabase e módulos abaixo |
| `js/core.js` | Cliente Supabase, estado, índices de processos, helpers e comunicação autenticada | Biblioteca Supabase |
| `js/auth.js` | Sessão, entrada, recuperação e regras de perfil | `core.js` |
| `js/mappers.js` | Conversão e carregamento de dados para o estado da aplicação | Cliente e estado de `core.js` |
| `js/realtime.js` | Atualizações recebidas durante o uso | Estado e renderizadores das áreas |
| `js/bootstrap.js` | Inicia a aplicação após os demais módulos | Deve carregar por último |

A aplicação usa **scripts clássicos**. Vários nomes globais são chamados por eventos registrados em outros arquivos ou por atributos do HTML. A divisão nesta rodada preservou esses nomes; uma futura migração para módulos ES exigirá trabalho próprio de compatibilidade.

## Áreas da aplicação

| Área | Arquivos | Onde começar a investigar |
|---|---|---|
| Navegação | `js/nav.js` | `navegarPara`, seleção de menus e subabas |
| Painel | `js/dashboard.js` | Indicadores e escolha da fonte de prazos |
| Atividades | `js/atividades.js`, `js/tarefas.js`, `js/prazos.js` | Listas e formulários nativos/históricos |
| Prazos integrados | `js/ng-prazos.js`, `js/ng-prazos/template.js`, `ng-prazos.css` | Controlador, estrutura visual e estilo, respectivamente |
| API dos prazos | `api/ng-prazos.js` | Encaminhamento autenticado ao backend existente |
| Pastas | `js/pastas.js` | Cadastro, edição, busca e paginação |
| Andamentos | `js/andamentos.js` | Instâncias, apresentação, movimentos manuais e detalhes |
| Grau do ato | `js/grau-processual.js` | Classificador compartilhado de intimações, órgão recursal e número CNJ; não reclassifica o histórico inteiro pela comarca atual |
| DataJud na pasta | `js/andamentos/datajud.js` | Consulta, gravação, recarga e status da sincronização |
| DataJud no servidor | `api/cnj-proxy.js`, `api/_lib/datajud.mjs` | Autenticação do endpoint, consulta e normalização |
| Intimações | `js/intimacoes.js`, `api/pje-proxy.js` | Importação, vínculos e apresentação |
| Documentos | `js/documentos.js` | Arquivos, tipos e vínculos de documentos |
| Agenda | `js/agenda.js` | Calendário, compromissos e interação |
| Financeiro | `js/financeiro.js` | Visão geral, cobranças, contas, despesas, séries e parcelas |
| Configurações | `js/configuracoes.js` | Clientes, equipe, áreas, preferências e modelos |
| Prospecção nativa | `js/prospeccao.js` | Pipeline da aplicação; não é o CRM externo da Andreia |
| Relatórios | `js/relatorio.js` | Filtros e exportações |

## Fontes de dados e limites

1. **Supabase:** autenticação e dados nativos do Legal Hub, incluindo pastas, andamentos, documentos e financeiro.
2. **Controle integrado na VPS:** prazos e publicações compartilhados do escritório, acessados por `api/ng-prazos.js`. Essa fonte também alimenta os indicadores do painel quando o controle integrado está ativo.
3. **Claudinho:** agenda pessoal de Lourenço, vinculada pelo backend existente. O frontend não deve replicar esse armazenamento nem recriar lançamentos para conciliar origens.
4. **DataJud:** acrescenta andamentos às pastas. Uma resposta parcial não certifica cobertura completa, e o nome de um movimento não define sozinho um prazo.
5. **DJEN:** entrada de intimações pelo fluxo existente, com cálculo/conferência e deduplicação no controle de prazos.

Os arquivos `js/prazos.js` e `js/ng-prazos.js` não são duas cópias intercambiáveis da mesma implementação: o primeiro mantém cadastros nativos/históricos, enquanto o segundo apresenta o controle integrado. O seletor da interface preserva essa distinção.

## VPS e publicação

- O push para `main` publica o frontend e os endpoints do projeto existente na Vercel.
- `ops/datajud/` versiona o coletor DataJud, a entrada DJEN e seus testes; os executáveis instalados na VPS são outra etapa de implantação.
- `ops/ng-prazos/` documenta a proteção contra duplicidades e contém o patch/testes do backend do controle integrado.
- Os agentes e as configurações de contas não fazem parte desta refatoração.

## Componentes que permanecem separados

`api/pje-cron.js`, `api/notificar-prazos-cron.js` e `supabase/functions/` atendem às rotinas existentes; os horários estão em `vercel.json`. `esaj-server/` contém um servidor separado, ligado ao fluxo legado de consulta. Esses componentes não foram migrados nem reorganizados nesta rodada.

A renderização financeira atual chama a conciliação de parcelas existentes. Uma futura separação de `financeiro.js` precisa distinguir cálculo, apresentação e essa operação de dados, com fixtures próprias; não considerar a chamada de `renderFinanceiro()` como um teste isolado de leitura.
