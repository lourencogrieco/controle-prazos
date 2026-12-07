# Controle de prazos integrado ao Legal Hub

A empresa NG usa a mesma base transacional da VPS do escritório, por uma API autenticada. A interface é nativa no Legal Hub, em Atividades → Prazos → Controle sincronizado, incluindo baixas, produtividade, iniciais e intimações. Não é um iframe, cópia estática nem outro coletor de DJEN.

A base SQLite e o fluxo de confirmação do Claudinho continuam sendo a fonte única. A identidade do usuário é validada no Supabase Auth e sua associação atual à empresa NG é conferida pelo servidor. Não se usa service_role, senha do painel ou credencial dos agentes. O proxy só encaminha as operações permitidas para um endereço fixo.

As alterações do Legal Hub chamam o mesmo Store usado pelo painel anterior: revisão otimista, request_id idempotente, fila de confirmação e auditoria. Baixas não confirmadas continuam em conferência. Não transformar baixa em protocolo ou distribuição sem confirmação e comprovante. Sócios/controller/coordenador/admin mantêm alteração de datas; o perfil advogado pode registrar cumprimento mas não remarcar datas por essa conexão.

Os 14 cadastros antigos do Legal Hub são preservados na opção Cadastros anteriores. Não são fundidos automaticamente por número de processo, pois atos distintos podem ter prazos distintos. O controle integrado usa os IDs originais dos 331 registros sincronizados, sem inserir cópias nas tabelas antigas. O número aumenta normalmente conforme chegam novos registros.

Ativação restrita à empresa NG; outros escritórios e os módulos de clientes, financeiro, tarefas e pastas permanecem no fluxo anterior. Na saída da conta, o componente remove os dados e para sua atualização. A atualização é feita apenas enquanto a aba está visível e não há formulário em gravação.

## Validação e reversão

Antes da atualização, foi executado o backup consistente do NG Prazos e copiado o código/configuração anterior em diretório privado na VPS. Os testes usam somente banco de laboratório; não cadastrar, dar baixa ou protocolar casos reais para testar.

Validar leitura autenticada com a conta NG, comparação por IDs, datas e baixas com o Claudinho, atualização de baixa em laboratório, repetição idempotente, tentativa por outra empresa e perfis sem permissão. Publicar primeiro a versão de conferência; só depois promover a versão testada.

Reversão do frontend: voltar ao deployment anterior; isso não apaga nem altera prazos. Reversão da conexão: desabilitar somente legalhub.enabled na configuração privada e reiniciar apenas ng-prazos. O painel antigo e seu sincronizador continuam funcionando.

Após a conferência autenticada em 07/12/2026, a tela separada foi desativada por `standalone_ui_enabled: false` na configuração privada da VPS. Os caminhos de tela redirecionam ao Legal Hub; a API, o sincronizador, os coletores e os agentes continuam ativos. Para reabrir temporariamente a tela, restaurar a opção para `true` e reiniciar somente o serviço de prazos.

A conferência final encontrou os mesmos 331 IDs no controle e no Claudinho, sem divergência de datas ou baixas. A interface autenticada mostrou pendentes e concluídos reais. O fluxo de baixa foi validado em banco de laboratório (aguarda confirmação, sem duplicar a operação), sem dar baixa em casos reais. Testes do servidor e da conexão passaram, incluindo autenticação, escopo, redirecionamentos inesperados e preservação da API após retirada da tela antiga.

Os indicadores gerais da página inicial e a lista de todas as solicitações do Legal Hub ainda se referem aos cadastros nativos anteriores. Para os prazos sincronizados, consultar **Atividades → Prazos → Controle sincronizado**; seus indicadores, intimações, baixas e produtividade usam a base integrada.
