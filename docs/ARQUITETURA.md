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
| Atividades | `js/tarefas.js`, `js/prazos.js` | Listas e formulários nativos/históricos |
| Prazos integrados | `js/ng-prazos.js`, `js/ng-prazos/template.js`, `ng-prazos.css` | Controlador, estrutura visual e estilo, respectivamente |
| Filtros dos prazos | `js/ng-prazos/filtros.js` | Intervalos de datas e responsável da sessão; funções de apresentação sem gravação ou sincronização |
| API dos prazos | `api/ng-prazos.js` | Encaminhamento autenticado ao backend existente |
| Cadastro e detalhe de pastas | `js/pastas.js` | Formulários, edição, vínculos e abertura do detalhe |
| Lista de pastas | `js/pastas/lista.js` | Consulta, busca e paginação; somente a resposta corrente atualiza a memória |
| Andamentos | `js/andamentos.js` | Instâncias, apresentação, movimentos manuais e detalhes |
| Grau do ato | `js/grau-processual.js` | Classificador compartilhado de intimações, órgão recursal e número CNJ; não reclassifica o histórico inteiro pela comarca atual |
| DataJud na pasta | `js/andamentos/datajud.js` | Consulta, gravação, recarga e status da sincronização |
| DataJud no servidor | `api/cnj-proxy.js`, `api/_lib/datajud.mjs` | Autenticação do endpoint, consulta e normalização |
| Intimações | `js/intimacoes.js`, `api/pje-proxy.js` | Importação, vínculos e apresentação |
| Documentos | `js/documentos.js` | Arquivos, tipos e vínculos de documentos |
| Agenda | `js/agenda.js` | Calendário, compromissos e interação |
| Financeiro — apresentação | `js/financeiro.js` | Entrada da área, visão geral, listas e filtros |
| Financeiro — recorrências | `js/financeiro/parcelas.js` | Calendário de parcelas, séries e conciliação existente |
| Financeiro — cadastros | `js/financeiro/cobrancas.js`, `js/financeiro/contas.js` | Formulários e operações existentes por área |
| Financeiro — despesas/baixas | `js/financeiro/despesas-baixas.js` | Despesas, reembolsos e baixa financeira; não é a baixa dos prazos |
| Financeiro — saídas | `js/financeiro/relatorios.js` | Recibos e exportações existentes |
| Configurações gerais | `js/configuracoes.js` | Tela geral, equipe/perfis e auditoria |
| Cadastros de configuração | `js/configuracoes/cadastros.js`, `js/configuracoes/clientes.js` | Áreas, tipos de pasta e clientes, respectivamente |
| Aparência | `js/configuracoes/tema.js` | Tema e preferências de apresentação por empresa |
| Modelos de documentos | `js/configuracoes/modelos.js` | Cadastro, variáveis e preenchimento; conteúdo dos modelos preservado |
| Prospecção nativa | `js/prospeccao.js` | Pipeline da aplicação; não é o CRM externo da Andreia |
| Relatórios | `js/relatorio.js` | Filtros e exportações |

## Fontes de dados e limites

1. **Supabase:** autenticação e dados nativos do Legal Hub, incluindo pastas, andamentos, documentos e financeiro.
2. **Controle integrado na VPS:** prazos e publicações compartilhados do escritório, acessados por `api/ng-prazos.js`. Essa fonte também alimenta os indicadores do painel quando o controle integrado está ativo.
3. **Claudinho:** agenda pessoal de Lourenço, vinculada pelo backend existente. O frontend não deve replicar esse armazenamento nem recriar lançamentos para conciliar origens.
4. **DataJud:** acrescenta andamentos às pastas. Uma resposta parcial não certifica cobertura completa, e o nome de um movimento não define sozinho um prazo.
5. **DJEN:** entrada de intimações pelo fluxo existente, com cálculo/conferência e deduplicação no controle de prazos.

A aba Prazos usa a tabela de `js/ng-prazos.js`. Ela inclui registros nativos por projeção, com deduplicação por vínculo explícito, e consulta a VPS apenas para a empresa integrada. O histórico e a edição de cada registro usam sua origem. O módulo `js/prazos.js` mantém o formulário usado nas pastas e nas intimações, inclusive cálculo auditável, corresponsáveis e permissões. O quadro de arrastar, o cadastro rápido e a consulta paralela da antiga aba foram retirados.

## VPS e publicação

- O push para `main` publica o frontend e os endpoints do projeto existente na Vercel.
- `ops/datajud/` versiona o coletor DataJud, a entrada DJEN e seus testes; os executáveis instalados na VPS são outra etapa de implantação.
- `ops/ng-prazos/` documenta a proteção contra duplicidades e contém o patch/testes do backend do controle integrado.
- Os agentes e as configurações de contas não fazem parte desta refatoração.

## Componentes que permanecem separados

`api/pje-cron.js`, `api/notificar-prazos-cron.js` e `supabase/functions/` atendem às rotinas existentes; os horários estão em `vercel.json`. `esaj-server/` contém um servidor separado, ligado ao fluxo legado de consulta. Esses componentes não foram migrados nem reorganizados nesta rodada.

A renderização financeira continua chamando a conciliação de parcelas existentes, agora localizada em `js/financeiro/parcelas.js`. Essa chamada foi preservada; não considerar `renderFinanceiro()` um teste isolado de leitura em produção. Os testes financeiros usam banco indisponível/fixtures e não conciliam o financeiro real.

As alterações de experiência dos prazos solicitadas durante esta revisão estão em `AJUSTES-POS-REVISAO.md`; não foram implementadas na separação do código.

Em `js/tarefas.js`, a lista global inicia em “Minhas tarefas”, usando o nome do perfil autenticado que corresponde ao campo de responsáveis já existente. Há alternativas para todas, uma pessoa ou tarefas sem responsável. Busca, tipo, situação, contadores e CSV compartilham `tarefasFiltradas()`. Os nomes são comparados integralmente e normalizados; tarefas com mais de um responsável aparecem uma única vez para cada usuário aplicável. Mudança de sessão/empresa reinicia a seleção em próprias tarefas. Esse filtro não altera atribuições, regras de acesso, kanban da pasta nem dados.

Verificado em 07/12/2026: abertura em próprias tarefas, troca para todas e seleção de outro responsável no site publicado, sem gravação nem exportação real. Contadores das colunas e cartões acompanharam a seleção. Testes isolados cobrem corresponsabilidade, nomes completos, troca de sessão, filtros combinados e CSV. Checagem completa aprovada: 43 arquivos JavaScript, 16 arquivos de testes e coletores.

## Produtividade por autoria (08/12/2026)

`js/produtividade.js` compartilha a resolução de identidade e data entre o painel inicial e a aba de produtividade. Um ID de prazo/tarefa concluído conta uma vez para o autor da baixa, independentemente dos responsáveis; as pendências continuam visíveis para todos os corresponsáveis. A autoria do controle integrado vem do histórico imutável projetado pelo servidor. No cadastro nativo, os gatilhos registram a sessão autenticada e preservam o primeiro autor em reenvios/edições de registros já concluídos. Reabrir limpa somente o crédito atual e acrescenta histórico, sem apagar a baixa anterior. A nova conclusão usa o novo autor. Retornos de gravação e atualizações recebidas trazem os metadados do banco para evitar autoria presumida na interface.

Registros sem autoria comprovada têm um único crédito no grupo “Autoria não identificada”. Não inferir autoria de responsável, importador ou conta técnica. A aba de produtividade usa a data efetiva da baixa quando disponível; somente o legado sem data usa a data interna, com aviso explícito. Protocolos/distribuições continuam separados e preservam suas regras. O quadro do painel identifica seu alcance como todo o histórico.
