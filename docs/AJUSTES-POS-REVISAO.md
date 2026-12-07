# Ajustes solicitados para depois da revisão do código

Registrados em 07/12/2026. Não implementar durante a separação estrutural; preservar primeiro o comportamento vigente. Não representam baixas, protocolos ou mudanças já realizadas.

## Simplificar o formulário de baixa

Implementado em 07/12/2026 por autorização específica: o formulário de cumprimento/reabertura apresenta somente o motivo e o botão de confirmação. O número do processo não é solicitado: o fluxo atual de baixa não cria uma pasta automaticamente.

- Lourenço considera excessivos os campos atuais. Simplificar para o motivo e avaliar a utilidade do número do processo/protocolo.
- O número só faz sentido para ele se servir à criação automática da pasta correspondente; evitar pedir informação sem uso no fluxo.
- Definir essa integração antes da alteração. Preservar histórico, responsável e sincronização com o Claudinho, sem exigir preenchimentos repetidos e sem confundir conclusão com confirmação de protocolo.

O motivo continua obrigatório e é enviado ao endpoint existente com versão e chave idempotente. O clique em “Confirmar baixa” fornece a confirmação de cumprimento exigida pelo contrato atual, sem afirmar protocolo nem registrar distribuição. O cadastro opcional de protocolo continua separado. Nenhuma mudança no backend, banco, agentes ou coletor foi necessária.

Verificação isolada com o código atual de `Store`: payload gerado pelo próprio controlador aceito, motivo e ator preservados no histórico, repetição com uma única operação na fila, confirmação do Claudinho reconciliada e nenhuma distribuição ou protocolo inferido. Os testes de interface também cobrem erro de confirmação/reenvio e reabertura. A checagem completa passou com 43 arquivos JavaScript, 15 arquivos de testes e coletores.

Conferência na versão publicada: aberto um prazo pendente e acionado apenas “Dar baixa” para exibir o formulário. Confirmados um único campo obrigatório (`reason`) e o botão “Confirmar baixa”. Nenhum campo foi preenchido nem formulário enviado; a aba de teste foi fechada.

## Visão inicial e filtros dos prazos

Implementado em 07/12/2026 após autorização específica, em etapa posterior à revisão estrutural.

- Ao abrir, mostrar os prazos do **dia atual** pelos quais o **usuário conectado** é responsável.
- Permitir escolher outro dia ou a visão da semana.
- Permitir alternar entre o próprio usuário, todos os responsáveis ou um usuário específico.
- Combinar filtros de data e responsável. Ajustar lista, contadores e paginação ao mesmo recorte, preservando as regras de acesso existentes.
- Não alterar as datas, responsáveis ou situações dos registros para implementar filtros.

O padrão de entrada é “Hoje” + “Meus prazos”, usando a identidade retornada pela sessão autenticada do controle integrado. “Escolher dia” revela um campo de data; “Esta semana” considera segunda a domingo. Os filtros anteriores de mês, próxima semana e histórico foram preservados. Lista, contadores e paginação seguem o mesmo recorte. Atualizações automáticas preservam a seleção; o filtro “Hoje” acompanha a virada da data em São Paulo.

Verificação: checagem completa de 43 arquivos JavaScript, 14 arquivos de testes e coletores aprovada. Testes isolados com identidades dos três advogados, paginação, data sem resultados, virada de dia/mês/ano e somente chamadas GET. No site publicado, conferidos os filtros iniciais, dia específico, semana, usuário específico e todos, com lista e contadores coerentes. Nenhuma baixa, edição de lançamento ou sincronização manual foi acionada. Backend, agentes e coletor do Claudinho permaneceram sem alterações.
