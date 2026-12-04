# Contas em Dia RC39 — pesquisa, paginação e refinamento de CSS

**NO-GO para produção.** Base RC38: `142fe6d95c0a8d4e51899eac2cb55e032639f42e1f6378477a2f82827e006bbf`. HTML RC39: `c1b69bdf49c812759afe6d3ab5853937ffaf7d1351179c3f330b653373452fba`. A reconstrução independente confirmou identidade do HTML e dos cinco arquivos PWA. Nenhuma publicação remota.

## Correções e escopo

- Quatro falhas de interface reproduzidas na RC38: perda de foco da paginação em três larguras (320, 390 e 1366 px) e filtros avançados comprimidos na mesma linha no desktop. As seis verificações passaram na RC39 final. O foco é levado ao status da página, incluindo a última página e a navegação de volta. O intervalo visível de registros é anunciado.
- Removidos estilos da antiga grade de busca e ações não usadas nesse formulário; a grade compartilhada de filtros agora ocupa uma coluna, os campos avançados se expandem em largura integral, e a paginação adapta os botões para telas pequenas. A limpeza foi localizada, não uma consolidação integral do CSS.
- A primeira candidata com agrupamento por data passou nas comparações, mas ficou aproximadamente cinco vezes mais lenta com datas distintas. Foi descartada. A versão final utiliza comparação lexicográfica estável das datas ISO válidas do esquema, sem alterar filtros, empates, ordem ou valores. O custo de ordenar a lista filtrada inteira permanece.
- A suíte compara consultas com um oráculo de seleção e ordenação estável, 100 mil registros com datas repetidas/distintas, 200 consultas determinísticas e fronteiras de páginas. A medição não equivale ao desempenho integral do aplicativo nem ao desempenho em Android físico.

## Microbenchmark local (Node v22.16.0, mediana de nove execuções alternadas)

| Cenário (100 mil) | Referência (ms) | RC39 (ms) | Variação do tempo |
|---|---:|---:|---:|
| datas repetidas, consulta sem texto | 46.48 | 40.63 | -12.58% |
| datas repetidas, consulta textual | 430.66 | 467.04 | +8.45% |
| datas distintas | 9.91 | 9.01 | -9.12% |

A consulta textual foi mais lenta nesta medição final; o ganho textual não foi consistente entre rodadas. Não se atribui ganho generalizado. As quatro verificações de equivalência passaram, sem alterar o livro financeiro.

## Validação final

- 42/44 etapas do executor com código zero, 49/49 testes do verificador; 24/24 núcleo, 342 verificações internas aprovadas e quatro informativas, 20 mil cenários de caixa/carteira, 62/62 interface, 100/100 contraste, 49/49 reflow, 18/18 migração sintética, 20/20 exportações PDF/CSV, contrato SW 8/8. Pesquisa RC38 6/6, equivalência RC39 4/4, paginação/layout RC39 6/6.
- RC33/RC34 visual por arquivo local retornaram `ERR_BLOCKED_BY_ADMINISTRATOR`; alternativas separadas em memória 21/21 e 15/15. Sondagem nativa de arquivo e localhost igualmente bloqueada. Não equivale à homologação de IndexedDB, quota, seletor nativo ou PWA.
- O executor inicial da tentativa descartada não constitui uma regressão da build final: seu gate recusou a divergência de módulo durante a troca da implementação. A nova execução foi realizada em diretório vazio e o gate final não apresentou erros de integridade. Evidências da tentativa descartada estão separadas, sem serem promovidas ao manifesto final.
- 23/35 requisitos aprovados; 12 bloqueados (11 originais e ui-mock). Nenhum requisito removido. Não houve mudança no esquema de dados, na criptografia ou no armazenamento; não houve aprovação da refatoração, segurança integral ou design comercial.

## Pendências

android-pwa, file-picker, full-a11y-security, full-finance-portfolio, full-visual, https-offline-update, indexeddb-native, migration-real, remote-ci, source-reconciliation, ui-mock, windows-pwa.

## Reprodução

`python tests/run_checks.py dist-novo` (diretório vazio), `python gate.py dist-novo`, `node tests/rc39_performance.mjs`, `python tests/rc39_pager.py CAMINHO_HTML resultado.json`. O executor e o gate retornam 1 pelos bloqueios registrados. Use dados sintéticos e preserve backup antes de homologar.
