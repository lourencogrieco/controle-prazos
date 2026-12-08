# Primeira etapa de segurança e backup

## Aplicado

- Backup externo diário criptografado no OneDrive às 03h55, com confirmação por download/hash, indicação de falha/atraso na tela e rotina independente do Mac. Ver `ops/backup/README.md` para cobertura e recuperação.
- Execução anônima removida de oito funções de alteração do Legal Hub, incluindo limpeza, alteração de perfil, convites e gravação de prazos. O provisionamento de contas foi fechado também para chamada direta de usuários autenticados, permanecendo interno. Permissões dos clientes autenticados e dos coletores existentes foram preservadas.
- Novos RPCs de snapshot restritos ao serviço e à empresa fixa; a chave da rotina externa permite somente obter esse snapshot e anexos para backup, sem acesso aos endpoints de alteração.
- Cabeçalhos HTTP para impedir enquadramento por sites externos, reduzir referências externas, evitar interpretação incorreta do conteúdo, restringir câmera/microfone/localização e reforçar HTTPS. A CSP desta etapa é deliberadamente limitada às diretivas compatíveis com o código existente; não é uma política completa contra XSS.
- Nenhuma senha de usuário foi trocada, não houve encerramento de sessões nem alteração de modelos, agentes, destinos DJEN, prazos, horários ou conexão do Claudinho.

## Evidências e limites

A cópia anterior da SQLite já era diária, mas estava só na própria VPS; integridade confirmada. PostgreSQL e anexos agora também têm cópia externa. Recuperação dos registros das 29 tabelas e 7 anexos e integridade/recuperação SQLite foram verificadas em ambiente isolado. A cópia adulterada foi rejeitada. Os testes de segurança não criaram usuários, convites, prazos, baixas, envios ou protocolos reais.

Conferência pública após restrição: consultas anônimas não retornaram pastas; provisionamento direto, snapshot e função de backup sem sua chave responderam sem dados/autorização. Testes SQL com fixtures confirmaram a preservação de acesso autenticado e interno. Os coletores com autenticação própria não tiveram suas permissões alteradas.

As verificações automáticas do Supabase foram consultadas. Avisos não equivalem todos a vulnerabilidade comprovada; funções expostas foram lidas antes da restrição. A ferramenta do conector ficou indisponível durante a etapa final; a função adicional de precisão foi implantada pelo cliente oficial com credencial temporária e somente sua migration, sem repetir migrations antigas.

## Próximas etapas de segurança, separadas e sem bloqueio silencioso

- Guardar segunda cópia do material de recuperação fora do Mac, separado do arquivo criptografado.
- Planejar autenticação em dois fatores com cadastramento de cada usuário e códigos de recuperação; não exigir 2FA antes do cadastramento, para não bloquear acessos.
- Rever endurecimento do SSH/firewall da VPS, com acesso alternativo de recuperação validado. Login SSH por senha/root ainda não foi desativado nesta etapa; mudanças podem afetar o terminal da hospedagem e exigem conferência própria.
- Revisar todas as permissões por perfil dentro do escritório: parte das políticas de dados valida vínculo à empresa; isso não certifica que cada restrição visual de cargo está imposta no servidor. Não foram redefinidos cargos nessa etapa.
- Tratar outros avisos do banco e a proteção de senhas vazadas conforme recursos do plano, sem contratação automática. O projeto compartilhado com Financeiro NG exige revisão para não interferir no outro aplicativo; seus buckets não utilizados não foram alterados.

Não declarar o sistema integralmente auditado, invulnerável, em conformidade LGPD ou pronto para exposição irrestrita com base nesta etapa.
