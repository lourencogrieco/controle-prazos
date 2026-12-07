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

Desativar o painel separado depois da conferência, preservando a API e o serviço de sincronização necessários ao Legal Hub. Não parar os coletores nem os agentes. A desativação da tela antiga ainda não foi aplicada nesta etapa.
