# Proteção entre DJEN e Claudinho

A correção em `claudinho-dedup.patch` foi aplicada ao backend existente `/opt/ng-prazos` sem alterar o Claudinho, agentes, contas ou modelos.

- Intimações já vinculadas a um prazo não geram outro lançamento pelo cálculo automático.
- Uma linha posterior do Claudinho com título e data coincidentes recebe vínculo ao prazo local existente, preservando a baixa.
- Quando há um prazo ligado a ato oficial no mesmo processo e a descrição/data divergem, o novo lançamento é retido em `agenda_reviews`. Ele aparece no Legal Hub para conferência; nenhum segundo prazo é criado automaticamente.
- O número do processo sozinho nunca determina que dois atos são iguais. A conferência permite escolher “É o mesmo prazo” ou “É outro ato; manter os dois prazos”, com motivo e confirmação obrigatórios.
- Em caso de possível duplicidade, uma criação pendente no Claudinho também é suspensa até a comparação. Confirmado o mesmo ato, essa criação é encerrada sem repetir o envio. Atos distintos são preservados.
- As comparações usam a versão da entrada recebida e uma operação idempotente. Mudanças durante a conferência exigem atualização. As linhas recebidas e as decisões ficam preservadas no banco e no histórico.

Fonte local: `/Users/lourencogrieco/Documents/Codex/2026-12-04/prazos-ng`. A aplicação do patch teve backup do código e do SQLite, verificação de que os arquivos na VPS ainda correspondiam à versão lida e reinício apenas de `ng-prazos.service`.

Verificações: 54 testes do backend passaram, incluindo os sete casos novos desta pasta. Em cópia isolada do banco real, a reimportação repetida das linhas do Claudinho manteve os mesmos 331 prazos. Não foram criados registros fictícios no banco de produção, protocolos ou baixas para testar. Os testes do frontend conferem a comparação, as datas brasileiras e o escape de texto recebido.

A comparação também normaliza números CNJ escritos só com os 20 dígitos, sem depender da máscara.

## Autoria da conclusão (08/12/2026)

`completion-author.patch` acrescenta à resposta de consulta `completed_by` e `completed_at`, derivados das transições do histórico imutável. Não escreve na SQLite, não muda responsáveis, fila, sincronização, versões ou recibos. Uma baixa pendente de confirmação continua sem contar como concluída. Reabertura encerra o crédito atual; a próxima baixa usa o novo autor. Edições de metadados e confirmações remotas não substituem a autoria. Importações/baixas remotas sem autor humano comprovado ficam sem autoria; não inferir pelo responsável atual.

Teste isolado contra uma cópia do código do serviço (sem banco ou configuração de produção):
`PYTHONPATH=/caminho/do/codigo python3 -m unittest discover -s ops/ng-prazos/tests -p test_completion_author.py`.

As solicitações nativas usam os campos de autoria preenchidos pelo banco no momento da transição, conforme `supabase/migrations/20261208120000_autoria_conclusao.sql`. Essa alteração é aditiva, sem preencher registros antigos nem alterar lançamentos. O histórico existente recebe eventos de conclusão/reabertura na mesma transação.

## Origem pessoal sem responsável explícito (08/12/2026)

`personal-source-owner.patch` corrige a projeção de consulta: um registro com `source_id`, `sync_target=claudinho` e responsável vazio pertence à agenda pessoal de Lourenço para os filtros de consulta. Não atualiza a coluna persistida, não interfere em atribuições explícitas aos sócios e não inclui registros nativos sem responsável. Isso não prova autoria de conclusão: os campos `completed_by` e `completed_at` continuam exclusivamente derivados do histórico.

Caso confirmado em leitura: novos prazos recebidos e adiantados para hoje estavam sincronizados, mas sem responsável explícito, ficando fora de “Meus prazos”. Depois da correção, os conjuntos de identificadores da fonte e da consulta do painel coincidiram, com um só registro por prazo. A API de integração do Claudinho fornece itens do tipo Prazo; itens pessoais do tipo Geral não devem ser importados como prazos jurídicos. Sete testes isolados de autoria/origem aprovados, incluindo preservação dos registros persistidos.

As baixas recebidas da agenda pessoal do Claudinho dão crédito ao titular desse canal quando o identificador de origem da transição confere com o do prazo. A consulta preserva o histórico e não atribui à baixa a hora da sincronização. Uma baixa iniciada no Legal Hub continua com a pessoa que a confirmou, mesmo quando o Claudinho devolve a confirmação.

## Distribuição de inicial confirmada na pasta

Ao criar ou editar a pasta do escritório, a confirmação grava a data do protocolo, quem protocolou e a referência do comprovante na mesma operação da pasta. Para importações confirmadas, envie `distribuicao_inicial` com `filed_on` (AAAA-MM-DD), `lawyer` (lourenco, lucca ou jeronimo) e `evidence`. Deixe esse campo ausente quando houver apenas data de abertura. O banco valida o processo, identifica quem registrou a confirmação e preserva a primeira confirmação.

O salvamento solicita a atualização da lista. A consulta autenticada do painel também recupera confirmações pendentes, inclusive após uma interrupção. O serviço usa a sessão do Legal Hub e o escritório já autorizado para a consulta. Em uma única transação, confere o CNJ, vincula o ID da pasta e registra o histórico. Uma distribuição manual anterior conserva seu ID. Divergências de data ou de autoria aparecem para conferência.

Arquivos do serviço: `folder_distributions.py` e `distribuicao-pasta.patch`. O teste `tests/test_folder_distributions.py` usa o código do serviço no PYTHONPATH e SQLite temporária.
