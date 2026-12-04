# Contas em Dia 1.7.0 RC37 — Resumo, Agenda e confiabilidade do executor

**NO-GO para produção.** A RC36 recebida foi reconstruída byte a byte: `2f27d49e29f95e466e52aec9e9ce4d4070cb0ba2a6358cbba2c3037aa8bbafc6`. HTML RC37: `5bf9fd020eaac62423c6857074d4fe15d698f4fe36880fece6971617e8618783`. Duas builds RC37 geraram HTML e cinco arquivos PWA idênticos. Nenhuma publicação ou alteração remota.

## Desenvolvimento realizado

- Extraídos para `src/domain/finance.mjs` os modelos puros `plannedOverview`, `calendarMonthModel` e `dayMovementSummary`. Sem DOM, persistência ou rede. Mantêm os valores em centavos e separam realizado/previsto, aporte/resgate. Compromissos vencidos ficam visíveis independentemente dos avisos financeiros. Contagem completa e amostra dos cinco primeiros de cada grupo, estável por data; não muda a lista original.
- O Resumo reutiliza a consolidação financeira já usada no gráfico de saldo. Eliminada uma varredura completa redundante do livro; a seleção limitada de compromissos evita ordenar toda a lista. Ganho percentual não medido.
- Visual: saldos negativos com cor semântica, hierarquia e contadores de compromissos, novo botão Hoje (preserva foco), contagem de movimentos mensais e cartões de movimento líquido realizado/previsto na Agenda e detalhe do dia. Mantidas paletas, temas, componentes e identificadores existentes. Não houve reescrita completa do CSS nem da interface.
- Corrigido o executor de núcleo: falhas registradas agora retornam código diferente de zero. A falha controlada foi injetada em cópia do harness: RC36 retornou 0; RC37 retornou 1. Os resultados instrumentados estão separados dos resultados reais. O gate executa seus próprios testes também quando há manifesto parcial, sem alterar critérios de aprovação. Novas provas de modelos/visual vinculadas por hash a requisitos existentes.
- Nenhuma mudança de esquema, criptografia ou persistência nesta rodada. Modularização integral, auditoria de segurança e acessibilidade integral permanecem abertas.

## Resultados desta build

- Executor: 38/40 etapas com código zero. As duas etapas de origem `file://` (RC33 e RC34 visuais) foram bloqueadas por ERR_BLOCKED_BY_ADMINISTRATOR. Alternativas em DOM e memória: 21/21 + 15/15; não substituem origem nativa.
- Núcleo 24/24, 342 verificações internas aprovadas e quatro informativas. 10.000 cenários de caixa e 10.000 de carteira aprovados. Interface geral em memória 62/62, contraste 100/100, reflow 49/49, migração sintética 18/18, exportações PDF/CSV 20/20, contrato SW 8/8.
- Modelos RC37 6/6; testes específicos de Resumo/Agenda 6/6 em 320/390/1366 px, sem erros de página. Testes do gate 45/45. Capturas de dados sintéticos.
- Primeira tentativa de teste visual RC37 não concluiu porque a fixture de importação omitira o objeto obrigatório `limits`. Corrigida a fixture, sem flexibilizar a validação do app, e a execução passou. Sondagem de origem file:// e loopback recusada. Não foram executados os testes nativos de quota nem instalação física.
- Gate: 23/35 requisitos aprovados, 12 bloqueados (11 originais e ui-mock pela falta de provas em origem de arquivo), sem divergências de integridade.

## Pendências

Os 11 requisitos originais permanecem abertos: IndexedDB nativo/quota; seletor externo; migração histórica real; finanças/carteira integral; segurança/acessibilidade integral; reconciliação de fontes/refatoração; design comercial integral; CI remoto; HTTPS/offline/atualização; instalação Windows e Android. A prova local de interface em origem de arquivo também permanece bloqueada. Não considerar a RC37 estável ou usar dados reais na homologação sem backup.

## Reprodução

`python build.py dist` e `python tests/run_checks.py dist-novo` (diretório vazio). `python gate.py dist-novo` retorna 1 enquanto houver bloqueios. `node tests/rc37_models.mjs` importa o domínio puro; `python tests/rc37_visual.py CAMINHO_HTML resultado.json` roda a interface com memória. As alternativas das suítes RC33/34 usam `--mock-storage` e ficam separadas dos resultados em origem real.
