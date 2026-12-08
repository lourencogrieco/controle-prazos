# Agenda → Outlook: envio manual

Implementação de 08/12/2026, habilitada inicialmente para a conta de Lourenço. O envio ao Outlook é manual. O retorno de alterações/exclusões de compromissos vinculados é automático, uma vez por hora, de 7h a 20h inclusive (America/Sao_Paulo). Não há importação da agenda pessoal restante nem alteração no Claudinho ou nos agentes.

## Uso

Na agenda, “Minha agenda” aparece primeiro e é o filtro inicial. Abra/crie um compromisso e conecte **seu próprio Outlook** pelo painel do formulário. Autorize na Microsoft o mesmo e-mail da sessão do Legal Hub e clique em “Já autorizei · conferir conexão”. A autorização não cria eventos. Com a conta conectada, o botão “Reconectar” fica dentro de “Configuração da conexão”, recolhido por padrão. Clicar em conectar/reconectar abre a Microsoft em outra aba e mantém o formulário preenchido.

“Enviar ao meu Outlook ao salvar” começa **desmarcado em toda abertura**. Sem marcar, a gravação é somente no Legal Hub. Marcado, o evento é primeiro salvo localmente e depois enviado para o calendário principal da conta autenticada. A duração é selecionável; eventos sem horário ocupam o dia inteiro. Datas usam o horário de São Paulo.

O vínculo permite atualizar o mesmo evento no Outlook em uma ação posterior explícita. Participantes do Legal Hub não são convertidos em convidados; nenhum convite é enviado. Excluir no Legal Hub mantém o evento do Outlook; a confirmação avisa isso. Eventos que passaram a ter convidados ou outro organizador no Outlook não são atualizados pela integração.

## Retorno automático autorizado

`agenda-outlook-pull` consulta somente os IDs exportados, sem criar, alterar ou excluir eventos na Microsoft. Título, data, horário, local e duração suportada são refletidos no mesmo registro nativo. Responsáveis, participantes e tipo local são preservados. Durações ainda não representadas pelo seletor e edições conflitantes ficam para conferência, com aviso no formulário, sem sobrescrever dados.

Exclusão só é aceita após duas respostas reais 404 do evento, com acesso ao calendário próprio confirmado no mesmo ciclo, ou cancelamento explícito do evento. Falhas de rede, token, permissão e limites da Microsoft preservam o registro. A exclusão é reversível: `outlook_deleted_at` retira o evento da agenda ativa; o registro e o histórico antes/depois permanecem no banco e no backup. Restaurar o mesmo ID no Outlook pode reativar o mesmo registro, sem duplicar. Um evento já removido nativamente não é recriado.

O mesmo bloqueio atômico do envio protege o retorno; a aplicação compara o registro completo antes de gravar, preservando edições concorrentes. Outro usuário vinculado impede exclusão global automática. As mudanças em `agenda_eventos` são entregues ao navegador autenticado pelo canal existente, com RLS da empresa; o carregamento e o canal removem registros excluídos logicamente.

`ops/outlook/` contém o cliente mínimo e as unidades `ng-legalhub-outlook.service/.timer`. O segredo próprio da chamada fica em `/etc/ng-legalhub-outlook/config.json`, root 0600, e no ambiente gerenciado da função; não usa credenciais de banco na VPS nem tokens dos agentes. A função fica sem verificação JWT da plataforma porque é servidor-servidor: exige segredo próprio, rejeita chamadas de navegadores e fixa empresa, contas e operações. O agendamento usa o fuso explicitamente, não recupera disparos perdidos fora do horário e a função também recusa execução de rotina fora da janela. O modo `--check` consulta e apresenta contadores planejados sem aplicar mudanças nos compromissos; não confundir com execução efetiva.

## Componentes e limites

- `js/agenda/outlook.js`: conexão, estado seguro por sessão/modal e envio explicitamente solicitado.
- `js/agenda.js`: gravação nativa e opção de exportação; erro no Outlook mantém o ID nativo para repetir sem recriar o evento no Legal Hub.
- `supabase/functions/agenda-outlook/`: autenticação pelo Supabase Auth, conferência de vínculo à empresa e leitura do evento canônico, autenticação Microsoft individual e execução do envio.
- `agenda_outlook_connections`, `agenda_outlook_flows`, `agenda_outlook_links`: dados privados com RLS, sem acesso direto de `anon`/`authenticated`. A função devolve somente metadados seguros da própria sessão.
- Tokens e códigos internos de dispositivo são cifrados por AES-GCM, com vínculo à empresa e ao usuário. A chave fica no ambiente gerenciado da função, fora do navegador, Git e biblioteca. Se a chave for perdida, reconectar as contas; não restaurar tokens indecifráveis.
- As três tabelas possuem `empresa_id` e entram na seleção existente do backup criptografado. Não alteramos o serviço de backup nem conexões de agentes.

A conexão usa **um novo consentimento/sessão por usuário**, reutilizando somente o identificador público do aplicativo Microsoft já registrado para perfil/calendário (“NG Andreia — Somente Agenda e Teams”). Nenhum token dos agentes é reutilizado, revogado ou substituído; o registro existente não é alterado. Escopos solicitados: `offline_access User.Read Calendars.ReadWrite`, sem e-mail/arquivos. `OUTLOOK_ALLOWED_EMAILS` limita a implantação inicial; habilitar outro usuário requer sua própria autorização.

## Duplicidades e confirmação

Há um único vínculo por empresa/usuário/evento, com bloqueio atômico para cliques concorrentes e IDs imutáveis do Outlook. Antes de criar, grava-se a intenção e um `transactionId` estável; a criação também leva uma propriedade privada com o ID do vínculo.

Se a resposta se perder, a repetição procura esse identificador exato. Sem um resultado único, **não faz outro POST**: pede conferência, preservando o registro. Não procurar por título/data e não apagar o vínculo para contornar a proteção. Atualizações usam PATCH no mesmo ID. A confirmação final depende de leitura no Outlook com título, data, hora e duração coincidentes; um recibo local sozinho não comprova sucesso.

## Validação

`node scripts/check.mjs` inclui testes isolados de autenticação/empresa, sessão de outro usuário, privacidade dos tokens, consentimento explícito, códigos cifrados, criação/atualização, resposta perdida, falha de persistência, ausência de recibo, convidados, meia-noite/dia inteiro e reinicialização desmarcada da interface. Nenhum teste escreve na Microsoft ou em dados do escritório.

A migração foi executada primeiro em PostgreSQL temporário com dados sintéticos: unicidade, isolamento por usuário, bloqueio de duas aquisições concorrentes, RLS e impossibilidade de ler tokens/chamar a função de bloqueio como usuário comum.

Conferência de produção deve separar: código publicado, conexão autorizada, consulta real do calendário e envio real. Sem login do titular não declarar a conexão concluída. Testes de escrita real exigem um compromisso explicitamente escolhido para isso; não criar reunião nem convite de teste por conta própria.
