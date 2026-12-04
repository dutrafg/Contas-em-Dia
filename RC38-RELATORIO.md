# Contas em Dia 1.7.0 RC38 — Lançamentos, Ajustes e formulários

**NO-GO para produção.** Base RC37 reconstruída e confirmada: `5bf9fd020eaac62423c6857074d4fe15d698f4fe36880fece6971617e8618783`. HTML RC38: `142fe6d95c0a8d4e51899eac2cb55e032639f42e1f6378477a2f82827e006bbf`. Duas builds coincidiram byte por byte, inclusive os cinco arquivos PWA. Nenhuma publicação ou mudança remota.

## Correções e escopo

- Na RC37, os testes reproduziram perda de foco após aplicar busca e persistência de filtro de texto de outra base após restaurar backup, em 320, 390 e 1366 px. Na RC38, IDs estáveis permitem que a rotina existente restaure o foco no campo ou botão. A restauração bem-sucedida reinicializa texto, categoria, situação, datas, valor, tipo e paginação de lançamentos e séries. Renomear categoria sem restaurar mantém o vínculo existente.
- `entrySearchModel` e `emptyEntryQuery` no módulo ES financeiro: uma passagem para os filtros combinados, ordenação estável por data, paginação de 50, sem mutar os registros. A comparação com 100 mil registros passou; ganho percentual de desempenho não medido. A rotina continua ordenando a lista filtrada inteira.
- Corrigida a prioridade do rótulo de recorrência encerrada sobre pausada. Alteração de apresentação, não uma mudança na regra de geração. Sem teste específico independente do rótulo nesta rodada.
- Design: contagem de resultados, ícone de filtro, ícones por grupo nos Ajustes e indicador de expansão, altura mínima de 44 px nos campos de lançamento e ação de salvar adaptada à largura. As capturas usam dados sintéticos. Os testes de tema confirmaram a permanência do grupo aberto. A consolidação integral do CSS e a refatoração geral permanecem pendentes; não houve mudança em esquema, criptografia ou política de armazenamento.
- A primeira asserção visual contou também os ícones de expansão; o seletor foi corrigido para contar somente os quatro ícones de seção. A execução final passou. Nenhuma falha foi removida da suíte. Evidência anterior preservada separadamente, incluindo os seis casos de defeitos reproduzidos e três casos de melhoria visual ainda ausente.

## Validação executada

- Executor: 40/42 etapas com código zero; as duas etapas de origem `file://` (RC33 e RC34) falharam com `ERR_BLOCKED_BY_ADMINISTRATOR`. Alternativas em memória 21/21 e 15/15, separadas das provas nativas. A sondagem localhost também foi recusada; seu código zero significa que registrou o resultado, não que a origem foi aprovada.
- Núcleo 24/24 e 342 verificações internas aprovadas, quatro informativas. 10 mil cenários de caixa + 10 mil de carteira. Interface 62/62, contraste 100/100, reflow 49/49, migração sintética 18/18, PDF/CSV 20/20, SW contrato 8/8.
- Pesquisa ES 6/6, incluindo 100 mil registros; interface RC38 9/9 nas três larguras, sem erros de página. Gate 47/47 testes próprios; 23/35 critérios aprovados, 12 bloqueados (11 originais mais `ui-mock`). Nenhuma alteração nos critérios originais.

## Pendências

android-pwa, file-picker, full-a11y-security, full-finance-portfolio, full-visual, https-offline-update, indexeddb-native, migration-real, remote-ci, source-reconciliation, ui-mock, windows-pwa. Quota IndexedDB, seletor externo, migração histórica real, validação integral financeira, segurança e acessibilidade, reconciliação/refatoração, design comercial completo, CI remoto, HTTPS/offline/atualização e instalação física continuam sem homologação. Não considerar esta candidata pronta para produção. Use somente dados sintéticos ou backup preservado durante a avaliação.

## Reprodução

`python build.py dist` (ou `python tests/run_checks.py dist-novo` com diretório vazio). `node tests/rc38_search.mjs`; `python tests/rc38_visual.py CAMINHO_HTML resultado.json`; `python gate.py dist-novo`. O executor retorna 1 nesta rodada devido às origens bloqueadas; o gate retorna 1 enquanto houver requisitos em aberto.
