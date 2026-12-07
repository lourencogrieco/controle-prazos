# Legal Hub

Antes de editar, leia `README.md`, `docs/ARQUITETURA.md` e o módulo correspondente. As orientações da biblioteca de Lourenço continuam aplicáveis.

- Faça alterações pequenas por responsabilidade, verificando uma etapa antes da seguinte. Preserve mudanças concorrentes e registre checkpoints separados no Git.
- O frontend usa scripts clássicos e funções globais, inclusive em handlers do HTML. Preserve nomes públicos e a ordem de carga; `bootstrap.js` é o último script.
- `js/andamentos.js` apresenta as pastas; `js/andamentos/datajud.js` sincroniza dados. Não tratar falha de consulta como ausência de movimentos, nem limpar uma lista válida quando a recarga falhar.
- `js/ng-prazos/template.js` contém a estrutura visual; `js/ng-prazos.js` contém o controlador. Preserve a integração, os filtros, a confirmação de baixas e a prevenção de duplicidades.
- O controle integrado usa o backend existente na VPS. Não criar outro armazenamento de prazos, alterar cálculos, migrar dados ou substituir o Claudinho para reorganizar código. Um processo pode conter vários atos e prazos distintos.
- Não alterar agentes, conexões, rotinas, modelos jurídicos ou formatação de peças para testar o frontend.
- Rode `node scripts/check.mjs`. Testes devem usar fixtures isoladas. Na conferência visual, navegue e consulte; não salve dados, envie mensagens, publique, protocole ou invoque crons como teste.
- Não registrar credenciais, exportações ou dados de clientes no Git, nos testes, na documentação ou no Obsidian. Chave publicável não é chave secreta.
- Documentos de auditoria antigos são referência histórica, não confirmação de falha atual nem autorização para executar recomendações. Confirme cada achado no código real e com reprodução.
- Não declarar a revisão completa de um módulo que recebeu apenas mudança de organização. Registre o alcance e o que continua pendente.
