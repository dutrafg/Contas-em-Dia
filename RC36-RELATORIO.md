# Contas em Dia 1.7.0 RC36 — segurança, modularização e design

**NO-GO para produção.** RC35 reconstruída byte a byte, SHA-256 `4ddf239605c4817a6fbdd5609f782400510aa775df12438d993f4e9be339ba0f`. Candidata RC36 `2f27d49e29f95e466e52aec9e9ce4d4070cb0ba2a6358cbba2c3037aa8bbafc6`. Reconstrução independente idêntica para o HTML e os cinco arquivos PWA.

## Desenvolvimento
- O contrato anterior verificava somente se as chaves de histórico antecediam a revisão atual. Duas regressões demonstraram que uma sequência com lacuna intermediária ou final podia receber nova gravação. A nova regra exige que um histórico não vazio seja um sufixo contíguo até revisão atual menos um. A retenção de prefixos antigos e as bases legadas sem histórico continuam aceitas. Uma cadeia parcial inválida bloqueia leitura/gravação e permite recuperação por cópia bruta, sem inventar registros ausentes. O teste usa transações simuladas, não certifica IndexedDB real.
- Extraídas operações puras de comparação, delta, ordem, inversão e validação de chaves para `src/domain/history.mjs`, importável independentemente de DOM e persistência. O build conserva as mesmas declarações dos dois módulos ES no HTML offline. O gate vincula os bytes e a evidência de teste de ambos ao runtime. Ainda há código de interface e persistência compartilhado em um runtime único; modularização integral não concluída.
- A tela Limites reutiliza um único `budgetSnapshot` para acompanhamento e histórico; filtro exato de valor em Lançamentos converte o valor uma vez antes de percorrer a lista. Redução estrutural de trabalho repetido, sem alegação de ganho percentual de desempenho (não medido).
- Design: orçamento sinaliza excedente previsto sem mudar consumo realizado; fechamento em Relatórios destacado em largura total no mobile e valor negativo semântico; corrigido espaço excessivo no formulário de categorias em coluna; tabela de lançamentos com datas inteiras e rolagem interna acompanhada de instrução. Preservadas cinco paletas, temas e fluxos anteriores. Capturas sintéticas de 320/390/1366 px.
- Gate mantém os 35 requisitos originais, exige as novas evidências. As provas alternativas DOM não substituem as de origem real. Testes de manipulação de evidência do gate foram executados também no manifesto parcial. Nenhuma publicação ou alteração remota.

## Resultados desta build
- Executor: 35/37 etapas com código zero; `rc33-visual` e `rc34-visual` bloqueadas por ERR_BLOCKED_BY_ADMINISTRATOR. `native-probe` gera diagnóstico de alcance: file:// e localhost bloqueados; não certifica armazenamento nativo.
- Núcleo: 24/24 testes, 342 verificações internas aprovadas, 10.000 cenários de caixa e 10.000 de carteira sem falhas. Interface DOM em memória 62/62, contraste 100/100, reflow 49/49, migração sintética 18/18, exportações 20/20, SW contrato 8/8.
- Cadeia de histórico: 2/4 na RC35, 4/4 na RC36. Módulo ES de histórico: 5/5. Refinamentos visuais: 6/6 (cenários com múltiplas asserções, 3 larguras). Alternativas RC33 e RC34: 21/21 + 15/15, separadas das provas nativas. Testes do gate: 43/43 em manifesto parcial; os dois testes de adulteração de interface forçam tentativa de aprovação, que continua rejeitada na ausência de evidência.
- Gate: 23/35 aprovados com evidência; 12 bloqueados (11 originais e ui-mock por ausência de provas de origem de arquivo). Zero divergências no gate. Nenhum dos 11 requisitos originais foi encerrado.

## Pendências
IndexedDB nativo/quota, seletor externo, migração histórica real, finanças/carteira integral, segurança/acessibilidade integral, reconciliação de fontes e refatoração, design comercial integral, CI remoto, HTTPS/offline/atualização e instalação física Windows/Android. Não usar base financeira real nos testes. O status de produção permanece bloqueado. Nenhuma mudança na main.

## Reprodução
`python build.py dist` e `python tests/run_checks.py dist-novo` em pasta vazia. `python gate.py dist-novo` retorna 1 enquanto houver bloqueios. `python tests/gate_test.py dist-novo` verifica o manifesto parcial ou completo. Repetir suítes nativas em origem autorizada e registrar evidências distintas. Use `--mock-storage` nas suítes RC33/34 apenas para verificações alternativas de interface.
