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
