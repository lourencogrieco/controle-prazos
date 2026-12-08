# Backup e recuperação do Legal Hub

Implantado em 08/12/2026. Sem mudança de plano ou contratação. Sem IA na rotina de backup.

## Cobertura e frequência

- Diariamente às **03h55 America/Sao_Paulo**, por `ng-legalhub-backup.timer` na VPS do escritório; não depende do Mac.
- Snapshot lógico consistente das tabelas do escritório no PostgreSQL: dados, identidades de conta, metadados de estrutura/funções/políticas/migrations e arquivos do bucket privado `documentos` sob o prefixo da empresa. O transporte em texto preserva a precisão numérica. Uma tabela nova sem campo de escopo faz a rotina falhar, em vez de ser ignorada.
- Cópia SQLite consistente dos prazos integrados, incluindo histórico, operações idempotentes e fila; código Python e configuração desse backend entram no arquivo criptografado.
- Os snapshots PostgreSQL e SQLite são individualmente consistentes; não representam uma transação distribuída entre os dois serviços.
- A cópia externa fica no OneDrive de `lourenco@ngadvogados.com.br`, pasta **Backup Legal Hub**, conferida sem compartilhamento com outras pessoas.
- Retenção de 30 cópias criptografadas locais. Não há exclusão automática no OneDrive. O backup diário antigo da SQLite foi preservado.
- A primeira cópia completa PostgreSQL em formato customizado foi guardada separadamente no OneDrive. As cópias diárias seguintes são snapshots lógicos delimitados ao escritório. A cópia PostgreSQL inicial é a base adicional de estrutura para uma recuperação assistida.

## Proteção e acesso

O arquivo é criptografado com CMS/AES-256-GCM antes de sair da VPS. A chave privada não fica nas VPS nem no OneDrive. Está no Mac, em `Documents/Backups Legal Hub/Recuperacao`, com permissões restritas; o FileVault está ativo. **O dono precisa guardar uma segunda cópia dessa chave em local seguro separado**. Perder todas as cópias torna os backups inacessíveis.

A Edge Function `legalhub-backup-manifest` faz sua própria autenticação com uma chave exclusiva e retorna somente leituras do escritório fixo e links de curta duração para seus anexos. A chave não permite executar outros endpoints nem alterar registros. A service-role permanece no ambiente gerenciado do Supabase. O RPC SQL é executável somente pelo serviço, sem acesso anônimo ou de usuários comuns. Segredos não integram o Git.

Para envio sem nova conexão Microsoft, a outra VPS apenas retransmite o arquivo **já criptografado** pelo helper de autorização OneDrive existente. Esse acesso SSH tem comando forçado, IP de origem e encaminhamentos restritos. O receptor só grava na pasta fixa, confere a identidade Microsoft e a ausência de compartilhamento, verifica o formato CMS e compara os bytes baixados do OneDrive. Não lê/descriptografa o backup, não copia credenciais e não altera configurações dos agentes. Não possui operação para apagar arquivos do OneDrive.

## Confirmação e falhas

Só há sucesso depois de leitura dos arquivos, integridade da SQLite, criptografia e recibo externo com tamanho e SHA-256 conferidos contra o download do OneDrive. A cópia local é preservada quando o envio falha. Concorrência é bloqueada por lock. Dados temporários ficam em diretório restrito e são removidos ao sair.

Estado privado: `/var/lib/ng-legalhub-backup/status.json`. A projeção sem segredos em `/var/lib/ng-prazos/backup-health.json` alimenta a tela de prazos. Falha ou última confirmação com mais de 36 horas gera aviso de conferência. Não foi configurado envio de alertas por e-mail/Telegram.

## Recuperação — sempre primeiro em ambiente isolado

1. Obter a cópia criptografada e os arquivos de recuperação guardados pelo dono. Não colocar a chave privada na VPS de backup nem na pasta de cópias do OneDrive.
2. `verify_recovery.py` verifica autenticação da criptografia, hashes dos componentes/anexos e integridade da SQLite. O modo `--local-postgres` cria um banco descartável somente no PostgreSQL local da porta 55439, restaura os registros das tabelas com seus tipos e compara os resultados; apaga esse banco ao terminar.
3. Recuperar a estrutura compatível a partir da cópia PostgreSQL inicial, migrations e metadados contidos no snapshot. Preparar usuários/identidades e dados em um projeto isolado antes de qualquer restauração em produção. Os dados de outras empresas do projeto compartilhado não devem ser substituídos.
4. Conferir pastas, clientes, documentos, vínculos, responsáveis, baixas e histórico. Repor os anexos conforme o manifesto, preservando os caminhos. Rever chaves, sessões e permissões; não reativar sessões antigas apenas por estarem no backup.
5. **Antes de iniciar sincronizadores/crons**, reconciliar a fila restaurada com o estado externo do Claudinho, usando os identificadores e recibos existentes. Uma restauração antiga não autoriza repetir operações já confirmadas, enviar mensagens ou protocolar.
6. Somente executar substituição em produção com autorização explícita, cópia do estado anterior e plano de reversão. A rotina de backup não contém restauração automática em produção.

## Testes executados

- Recuperação isolada e comparação dos registros das 29 tabelas atuais, 7 anexos e SQLite a partir de uma cópia real; nenhum lançamento de produção alterado.
- Criptografia adulterada rejeitada; dados da cópia externa comparados por SHA-256 após download.
- Fixtures: chave ausente/incorreta, escopo de outra empresa, assinatura de anexos inválida, precisão numérica, recibo divergente, limite de tamanho, falta de dados e projeção de saúde sem segredos.
- Horário do timer e isolamento de recursos conferidos. Um erro de implantação durante a preparação foi registrado como falha sem apagar a última cópia confirmada; a execução final completa foi confirmada.

Limites: a validação de recuperação conferiu registros/arquivos e o banco de prazos, não recriou uma operação completa do escritório em outro Supabase. Não é certificação de segurança ou cobertura de todos os produtos da conta. Documentos que continuam exclusivamente no OneDrive seguem também a proteção/recuperação desse serviço; o backup do Legal Hub copia seus próprios anexos e mantém as referências externas.
