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
