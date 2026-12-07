# Controle de prazos integrado ao Legal Hub

A empresa NG usa a mesma base transacional da VPS do escritório, por uma API autenticada. A interface é nativa no Legal Hub, em Atividades → Prazos → Controle sincronizado, incluindo baixas, produtividade, iniciais e intimações. Não é um iframe, cópia estática nem outro coletor de DJEN.

A base SQLite continua sendo a fonte única. Os prazos pessoais de Lourenço mantêm a confirmação no Claudinho; os de Lucca e Jerônimo são geridos e baixados diretamente no Legal Hub, sem criar operações na agenda pessoal. A identidade do usuário é validada no Supabase Auth e sua associação atual à empresa NG é conferida pelo servidor. Não se usa service_role, senha do painel ou credencial dos agentes. O proxy só encaminha as operações permitidas para um endereço fixo.

As alterações do Legal Hub chamam o mesmo Store usado pelo painel anterior: revisão otimista, request_id idempotente, fila de confirmação e auditoria. Baixas de prazos vinculados à agenda pessoal continuam em conferência até a confirmação do Claudinho. Para Lucca e Jerônimo, a baixa é confirmada na transação local, com responsável autenticado, motivo, evidência e histórico. Não transformar baixa em protocolo ou distribuição sem confirmação e comprovante. Sócios/controller/coordenador/admin mantêm alteração de datas; o perfil advogado pode registrar cumprimento mas não remarcar datas por essa conexão.

Os 14 cadastros antigos do Legal Hub são preservados na opção Cadastros anteriores. Não são fundidos automaticamente por número de processo, pois atos distintos podem ter prazos distintos. O controle integrado usa os IDs originais dos 331 registros sincronizados, sem inserir cópias nas tabelas antigas. O número aumenta normalmente conforme chegam novos registros.

Ativação restrita à empresa NG; outros escritórios e os módulos de clientes, financeiro, tarefas e pastas permanecem no fluxo anterior. Na saída da conta, o componente remove os dados e para sua atualização. A atualização é feita apenas enquanto a aba está visível e não há formulário em gravação.

## Validação e reversão

Antes da atualização, foi executado o backup consistente do NG Prazos e copiado o código/configuração anterior em diretório privado na VPS. Os testes usam somente banco de laboratório; não cadastrar, dar baixa ou protocolar casos reais para testar.

Validar leitura autenticada com a conta NG, comparação por IDs, datas e baixas com o Claudinho, atualização de baixa em laboratório, repetição idempotente, tentativa por outra empresa e perfis sem permissão. Publicar primeiro a versão de conferência; só depois promover a versão testada.

Reversão do frontend: voltar ao deployment anterior; isso não apaga nem altera prazos. Reversão da conexão: desabilitar somente legalhub.enabled na configuração privada e reiniciar apenas ng-prazos. O painel antigo e seu sincronizador continuam funcionando.

Após a conferência autenticada em 07/12/2026, a tela separada foi desativada por `standalone_ui_enabled: false` na configuração privada da VPS. Os caminhos de tela redirecionam ao Legal Hub; a API, o sincronizador, os coletores e os agentes continuam ativos. Para reabrir temporariamente a tela, restaurar a opção para `true` e reiniciar somente o serviço de prazos.

A conferência final encontrou os mesmos 331 IDs no controle e no Claudinho, sem divergência de datas ou baixas. A interface autenticada mostrou pendentes e concluídos reais. O fluxo de baixa foi validado em banco de laboratório (aguarda confirmação, sem duplicar a operação), sem dar baixa em casos reais. Testes do servidor e da conexão passaram, incluindo autenticação, escopo, redirecionamentos inesperados e preservação da API após retirada da tela antiga.

A página inicial agora consulta a mesma base integrada para prazos a vencer, vencidos, alertas, próximos prazos e produtividade de prazos. Clicar em um próximo prazo abre o registro integrado. Tarefas, intimações nativas, agenda e financeiro mantêm suas fontes anteriores. A lista antiga de todas as solicitações permanece histórica; para operar os prazos, usar **Atividades → Prazos → Controle sincronizado**. Falha de leitura sinaliza indisponibilidade, preserva os últimos dados e não usa os cadastros antigos como substitutos silenciosos.

## Independência dos parceiros

`tasks.sync_target` distingue `legalhub` de `claudinho`. Novos prazos de Lucca/Jerônimo (manuais ou derivados de publicações) não entram na outbox pessoal. Reatribuir um registro pessoal a um parceiro transfere a gestão local em uma alteração auditada, preservando o ID de origem para deduplicação. Importações posteriores não sobrescrevem a baixa local. Reatribuir esse registro depois não reconecta silenciosamente a agenda pessoal. O cálculo dos parceiros roda mesmo com a agenda pessoal indisponível.

Validação: 47 testes Python, teste da ponte, testes do proxy e da projeção do dashboard; baixa sintética pelo perfil advogado mostrou “Baixa registrada no Legal Hub”, sem fila no Claudinho e sem inferir protocolo. Nenhum prazo real foi concluído para testar. A migração preservou os 331 registros existentes e seus estados.
