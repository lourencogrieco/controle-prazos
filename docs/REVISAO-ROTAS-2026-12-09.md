# Revisão de rotas do Legal Hub · 9 de dezembro de 2026

## Falhas reproduzidas

| Ação | Comportamento anterior | Resultado verificado |
|---|---|---|
| Abrir Minhas atividades a partir de Tarefas | A seleção do menu e o clique programático chamavam Prazos duas vezes. Atalhos do painel também aplicavam o destino por cliques e temporizadores sucessivos. | A navegação escolhe a aba e executa uma renderização com o filtro solicitado. Uma rota desconhecida ou negada conserva a tela anterior. |
| Adicionar solicitação → Evento, após editar outro evento | O modal reaparecia com o identificador do evento anterior. | O cadastro abre com título e identificador vazios, pela mesma função da Agenda. |
| Criar prazo pela pasta ou pelo menu de solicitações | A pasta abria o formulário antigo. O menu também podia perder o vínculo com a pasta. | No escritório integrado, as entradas de cadastro manual usam o mesmo formulário e a operação tasks/manual. O teste com duas pastas de mesmo número visível confirmou o ID da pasta escolhida e o número administrativo. O cadastro geral inicia sem pasta. |
| Conferir publicação vinculada à VPS que deixou de estar disponível | Se o detalhe não abria, o fluxo podia seguir para um segundo cadastro, local. | O sistema informa a indisponibilidade e interrompe o lançamento naquela origem. A via de intimação exclusivamente nativa continua atendendo ao seu próprio registro. |
| Consultar prazos e solicitações na pasta | O prazo integrado exibia a data interna sob o título “Prazo fatal”. A aba de solicitações só consultava os prazos nativos. | A pasta mostra as datas separadas e os corresponsáveis. Os dois quadros consultam prazos vinculados e descartam espelhos por identidade. Outros atos do mesmo processo continuam independentes. |
| Editar um item que saiu da lista | Agenda, prazo, tarefa, oportunidade, cobrança, conta a pagar, despesa e modelo de documento abriam o formulário de inclusão. | Os oito fluxos interrompem a edição e informam que o registro está indisponível. |
| Abrir publicação federal | Qualquer sigla TRF gerava um endereço do TRF1. Para STJ era montado um link de pesquisa de acórdãos. | Quando a publicação traz um link reconhecido, o botão identifica que abre a publicação. Na ausência de destino aceito o atalho é omitido. |

## Como repetir a conferência

- Na raiz do repositório, execute `node scripts/check.mjs` com Node que suporte TypeScript. Foram verificados 55 arquivos de código JavaScript, 35 arquivos de testes, os coletores DataJud e DJEN, a rotina de backup e os conectores de intimações e avisos em laboratório. A execução direta de `node --test tests/*.test.cjs tests/*.test.mjs api/_lib/*.test.mjs` registrou **144 testes aprovados**.
- Com o Playwright disponível para o Node e o Chrome instalado, execute `node tests/rotas.browser.cjs`. O teste carrega o HTML e os scripts do repositório, bloqueia a rede externa e simula o servidor. Verifica o caminho até o envio, os dados do PAD, a pasta selecionada, as datas, a sessão de advogado, a falha da publicação e o duplo clique. A segunda submissão simultânea produziu **uma única operação** no servidor simulado. O navegador também verificou os oito casos de edição obsoleta.
- Os **25 testes adicionais** de `ops/ng-prazos/tests` passaram com uma cópia do código do serviço de prazos, as dependências de teste e um banco temporário. Exercitam, entre outros, vínculo, conferência de duplicidade, autoria, alterações de datas e baixa.
- A inspeção dos scripts procurou declarações globais de função com o mesmo nome e inscrições literais repetidas de evento no mesmo ID. As duplicidades de comportamento apareceram na interação entre funções diferentes. Por isso o teste em navegador faz parte da revisão.
- Os caminhos de consulta, criação por intimação, cadastro manual e atualização no serviço de prazos atendem operações distintas. O cadastro a partir de publicação mantém a identidade do ato. Unir lançamentos apenas pelo número do processo apagaria essa distinção.

## Pontos que merecem outra etapa

- **Pastas → Atendimento** foi concluído na etapa seguinte. O cadastro grava na pasta aberta. Busca por cliente ou assunto, tipo e intervalo de datas filtram a lista e o relatório CSV completo. Os testes com PostgreSQL descartável e navegador estão em `tests/atendimento-pasta.sql` e `tests/atendimento-pasta.browser.cjs`.
- **Pastas → Solicitações** usa os prazos da pasta aberta. Busca, situação, prazo fatal e responsável filtram juntos os cartões e suas contagens. O teste isolado de duas pastas está em `tests/solicitacoes-pasta.browser.cjs`.
- No salvamento de pastas, a função legada de busca de sessão também examina chaves de outros projetos presentes na mesma origem. Revisar essa recuperação de sessão e sua relação com renovação e troca de usuário em uma etapa de autenticação.
- O teste de rotas não mede a disponibilidade atual dos tribunais, a entrega real de avisos, a execução agendada na VPS nem a restauração do banco do escritório. Esses itens exigem evidências operacionais próprias. Nenhum lançamento ou compromisso real foi usado para os ensaios.
