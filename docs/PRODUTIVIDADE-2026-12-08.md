# Autoria e contagem da produtividade

Implementado: uma conclusão por ID e autor efetivo, separada da atribuição de responsáveis. Corresponsabilidade continua válida na visualização das pendências. O frontend não pode escolher ou enviar o autor da baixa. Edição posterior ou reenvio não transfere o crédito. Reabertura e nova baixa mantêm os eventos anteriores e usam somente a autoria da conclusão vigente.

Validação isolada:

- JavaScript: painel e aba de produtividade, corresponsabilidade, reenvio/ID repetido, autoria ausente, identidades da sessão, retorno autoritativo da gravação e data da baixa no fuso de São Paulo. `node scripts/check.mjs` aprovado (44 arquivos JavaScript, 17 arquivos de testes e coletores).
- SQLite temporária: autoria diferente do responsável, repetição idempotente, reabertura/nova baixa, edição de responsável, uma única operação na fila, confirmação do Claudinho sem perda de autoria e consulta sem alteração de dados. Cinco testes aprovados.
- PostgreSQL local isolado: metadados preenchidos pela sessão, tentativa de autoria falsa ignorada, repetição/edição sem outro crédito ou evento, reabertura e histórico preservado, tarefas e prazos, legado sem autoria inventada e usuário sem vínculo recusado. `tests/autoria-conclusao.sql` aprovado.

Implantação: alteração aditiva no cadastro nativo, sem preenchimento retroativo; projeção de leitura no backend existente, com cópia do código anterior. Consulta da SQLite de produção validada com conexão explicitamente somente leitura. Quantidade e checksum dos campos preexistentes nas tabelas nativas permaneceram iguais antes/depois da alteração. Nenhum lançamento real foi concluído, reaberto ou reatribuído como teste. Não houve chamada de envio ao Claudinho nem mudança em agentes, contas ou horários.

Limite histórico: registros sem autor humano comprovado continuam identificados como “Autoria não identificada”. A ausência não é substituída pelos responsáveis atuais. Protocolo de peça e distribuição mantêm seus indicadores próprios.
