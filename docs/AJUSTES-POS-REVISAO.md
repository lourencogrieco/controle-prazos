# Ajustes solicitados para depois da revisão do código

Registrados em 07/12/2026. Não implementar durante a separação estrutural; preservar primeiro o comportamento vigente. Não representam baixas, protocolos ou mudanças já realizadas.

## Simplificar o formulário de baixa

- Lourenço considera excessivos os campos atuais. Simplificar para o motivo e avaliar a utilidade do número do processo/protocolo.
- O número só faz sentido para ele se servir à criação automática da pasta correspondente; evitar pedir informação sem uso no fluxo.
- Definir essa integração antes da alteração. Preservar histórico, responsável e sincronização com o Claudinho, sem exigir preenchimentos repetidos e sem confundir conclusão com confirmação de protocolo.

## Visão inicial e filtros dos prazos

- Ao abrir, mostrar os prazos do **dia atual** pelos quais o **usuário conectado** é responsável.
- Permitir escolher outro dia ou a visão da semana.
- Permitir alternar entre o próprio usuário, todos os responsáveis ou um usuário específico.
- Combinar filtros de data e responsável. Ajustar lista, contadores e paginação ao mesmo recorte, preservando as regras de acesso existentes.
- Não alterar as datas, responsáveis ou situações dos registros para implementar filtros.
