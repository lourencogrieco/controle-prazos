# CNJ/DataJud — Legal Hub

Rotina independente em `ng-datajud.service`, sem usar tokens de IA, reiniciar agentes ou alterar DJEN/PJe. Consulta às 7h de Brasília, diariamente; retentativas às 7h20 e 7h40 somente se o lote anterior não terminou. Não depende do Mac. Nenhum serviço pago foi adicionado.

A chave pública vigente do CNJ fica em `DATAJUD_API_KEY` na Vercel e no arquivo privado da VPS `/etc/ng-datajud/config.json`. A credencial de gravação da VPS é aleatória, revogável e limitada pela função SQL à empresa configurada. Não é uma chave `service_role`. Chaves nunca entram no repositório.

`datajud_job_pastas` lista pastas com CNJ e não arquivadas. `datajud_sync_pasta` valida empresa e processo atual, serializa por pasta e insere sem sobrescrever registros. As restrições existentes impedem replay duplicado. Os registros manuais são preservados. Falha, limitação ou processo não indexado ficam registrados em `datajud_sync_state` e aparecem na pasta, sem apagar os dados antigos. O recibo global fica em `/var/lib/ng-datajud/last-run.json`.

O DataJud fornece metadados. **Data do movimento não é data de publicação/ciência. Não são criados prazos a partir de nomes de movimentos.** A entrada e o cálculo de prazos continuam pelo fluxo oficial DJEN já existente, com suas conferências, vínculo e prevenção de duplicidades. Um andamento que indique intimação, sem teor ou marco inicial, exige consulta ao ato no DJEN/eproc. Não existe leitura de documentos sigilosos pela API pública.

## Verificação

```
python3 /opt/ng-datajud/worker.py --config /etc/ng-datajud/config.json --check
systemctl list-timers ng-datajud.timer
systemctl status ng-datajud.service
```

`--check` valida configuração e lista pastas sem gravar no banco nem consultar processos. `--force --limit 1` testa uma consulta real com recibo. HTTP 429/indisponibilidade interrompem o lote para não sobrecarregar o CNJ; a retentativa fica a cargo do timer. Estado de sucesso só é registrado após confirmação de persistência.

Testes locais: `node --test tests/datajud.test.mjs` e `python3 -m unittest discover -s ops/datajud -p 'test_*.py'`. A implantação também foi testada em transação revertida no banco: primeira inclusão, replay com fuso equivalente, credencial inválida e CNJ divergente. Sem dados fictícios persistidos.

Documentação oficial: https://datajud-wiki.cnj.jus.br/api-publica/acesso/ e https://datajud-wiki.cnj.jus.br/api-publica/endpoints/

## Intimações e prazos às 7h

`ng-legalhub-djen.timer` coleta diretamente o DJEN às 7h e às 7h20 nos dias úteis, com janela de recuperação de sete dias, paginação completa e validação exata de OAB/SP dos três advogados. Não usa IA e não envia avisos. O recibo fica em `/var/lib/ng-datajud/djen-last-run.json`. A gravação passa pelo endpoint já existente de publicações (`127.0.0.1:8790`), preservando as chaves oficiais e a deduplicação compartilhada entre os três.

Essa rotina adicional não altera os horários ou arquivos dos agentes. O mecanismo existente do controle de prazos processa a entrada: Lucca e Jerônimo têm cálculo automático quando o ato, o destinatário e o calendário são inequívocos; os demais casos ficam para revisão. Os registros de Lourenço continuam vinculados ao fluxo Aia/Claudinho, sem criar uma segunda agenda. A coleta DJEN independe do resultado da consulta DataJud.

Transporte DJEN usa IPv4/curl, como o coletor oficial já validado no escritório; a tentativa com urllib recebeu bloqueio HTTP e foi substituída antes da ativação. Teste de leitura real: 111 atos com OAB de Lourenço, 14 de Lucca e 27 de Jerônimo na janela consultada em 07/12/2026; as listas podem se sobrepor e não representam necessariamente novos atos. Nenhum dado de cliente faz parte dos testes versionados.

A coleta DataJud usa consultas em lotes de até 20 processos do mesmo tribunal, com separação exata por CNJ, conferência de cobertura e transporte IPv4/curl. Cabeçalhos privados são fornecidos pela entrada padrão, nunca por argumentos de processo. A primeira tentativa urllib foi limitada; a alternativa oficial HTTPS respondeu HTTP 200. O processo de Paula não foi localizado nessa consulta pública, sem alteração do cadastro.

A proteção adicional contra a entrada posterior do mesmo prazo pelo Claudinho está documentada em `../ng-prazos/README.md`. A consulta DataJud ainda apresentou limitação/timeout no lote real; isso é registrado como falha, mantendo a retentativa agendada e sem transformar a falha em ausência de andamentos.

## Validação de gravação real — 07/12/2026

A investigação da resposta oficial identificou `es_rejected_execution_exception` na fase de consulta: fila de busca do CNJ saturada. HTTP 429, nesse caso, não é falha da credencial. Também houve HTTP 200 com partes da pesquisa rejeitadas; esse retorno não comprova cobertura completa.

A consulta agora usa filtros exatos por CNJ, sem cálculo de relevância, e solicita somente os campos necessários. Respostas parciais podem acrescentar os movimentos efetivamente encontrados para o número exato da pasta, sem classificar processos ausentes como “não encontrados”. O estado `partial` é exibido no Legal Hub; `last_success` só é atualizado em uma resposta completa. O banco recusa marcar como concluída uma resposta declarada incompleta.

Foi confirmada a primeira importação real: quatro movimentos do DataJud foram persistidos na pasta existente e apareceram na seção recursal do Legal Hub, preservando a intimação já vinculada ao STJ. A segunda importação do mesmo retorno acrescentou zero registros. A comparação dos dados de prazos, publicações, protocolos e fila de saída do Claudinho antes/depois foi idêntica. Recibos completos e dados de clientes permanecem apenas no diretório privado `validation` da VPS, fora do repositório.

Essa evidência confirma a gravação e a deduplicação reais; não certifica que todas as pastas receberam uma consulta completa enquanto o CNJ estiver sobrecarregado.

Uma segunda pasta recebeu 40 movimentos reais do DataJud, preservando seus dois registros manuais. A verificação agrupada no banco encontrou zero grupos duplicados. Os 331 prazos, 189 publicações e as tabelas de protocolos/fila do Claudinho conservaram as mesmas contagens e os mesmos resumos criptográficos após as duas importações.

O coletor aceita `--numero CNJ --force` para validar ou repetir uma pasta cadastrada pelo mesmo caminho da rotina diária. Esse modo grava seu recibo em `case-runs`, separado de `last-run.json`: um teste individual jamais marca o lote diário das demais pastas como concluído.
