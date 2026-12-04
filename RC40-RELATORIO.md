# Contas em Dia RC40 — otimização de busca e paginação compartilhada

Base RC39; HTML original reconstruído com hash idêntico: `c1b69bdf49c812759afe6d3ab5853937ffaf7d1351179c3f330b653373452fba`. HTML RC40: `d29be20154bc156b335393bca700070691b49b2490c8df85fedb29b5d073c93a`. Reconstrução independente: HTML e cinco arquivos do PWA idênticos aos testados.

## Alterações
- Pesquisa: caminho rápido ASCII e normalização Unicode com caixa padrão, evitando resolver locale por registro. Comparação com a implementação RC39, sem cache persistente; mantém os filtros, ordem e paginação. Casos de acentos, Unicode, ASCII, edição e 100 mil registros: 4/4. Sem alteração do esquema financeiro, criptografia ou armazenamento.
- Paginação: componentes compartilhados, intervalo de registros, foco após troca de página, CSS reutilizado. Alterações nos controles da Agenda, Relatórios, recorrências e carteira. Testes direcionados da Agenda e Relatórios em três larguras: RC39 0/6, RC40 6/6. Os demais paginadores não receberam testes direcionados específicos nesta rodada. Capturas de Agenda e Relatórios em 320, 390 e 1366 px.

## Medições de desempenho
Node v22.16.0, 100 mil registros sintéticos, mediana de sete execuções por versão, ordem alternada. Primeira medição e repetição no executor:

| Cenário | RC39 inicial ms | RC40 inicial ms | RC39 repetição ms | RC40 repetição ms |
|---|---:|---:|---:|---:|
| textual mista | 282.82 | 111.39 | 236.52 | 94.06 |
| textual ASCII | 269.89 | 117.58 | 232.68 | 87.53 |
| sem texto | 28.54 | 28.77 | 30.22 | 29.81 |

Resultados locais, não medição em smartphone. A consulta sem texto variou pouco entre rodadas; não se conclui melhoria nessa modalidade.

## Validação
- 44/46 etapas do executor com código zero. RC33/RC34 visual bloqueadas por ERR_BLOCKED_BY_ADMINISTRATOR em file://; alternativas em memória 21/21 e 15/15.
- 20.000/20.000 cenários financeiros; 24/24 núcleo; 342 verificações internas; 62/62 interface geral; 100/100 contraste; 49/49 reflow; 18/18 migração sintética; 20/20 exportações; 51/51 testes do gate; 4/4 novos testes de busca; 6/6 novos testes de paginação.
- Sondagem de file:// e localhost bloqueada. Não houve homologação nativa de IndexedDB, instalação física ou atualização HTTPS. Nenhuma publicação remota nem alteração na main.
- Design comercial, refatoração integral e auditoria de segurança integral continuam incompletos. CSS consolidado apenas nos componentes alterados.

## Gate
23/35 requisitos aprovados; 12 bloqueados. NO-GO. Nenhum critério removido.
- android-pwa
- file-picker
- full-a11y-security
- full-finance-portfolio
- full-visual
- https-offline-update
- indexeddb-native
- migration-real
- remote-ci
- source-reconciliation
- ui-mock
- windows-pwa

## Reprodução
`python tests/run_checks.py dist-novo` (diretório vazio), `python gate.py dist-novo`. Os códigos de saída não zero são esperados enquanto os bloqueios permanecerem. Consulte as evidências para distinguir falhas e restrições.
