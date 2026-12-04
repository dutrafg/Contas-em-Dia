# Contas em Dia RC34 — refinamentos de interface

Base da rodada RC33, SHA-256 `e856501731d8bbcf927c5035cbfdf4486680aa828e6f2feaec967eaff96ca447`. HTML RC34 SHA-256 `9bf28a028031b6255870786189fd187c944e4258c06d3e90398026b2a72ff3c5`. Duas compilações da RC34 produziram o mesmo HTML e os mesmos cinco arquivos do PWA.

| Item | Resultado |
|---|---|
| Navegação mobile | Faixa rolável com setas acionáveis que aparecem quando o menu tem conteúdo fora da área visível. Cada seta indica a disponibilidade na sua direção, preserva foco e respeita a preferência de movimento reduzido. |
| Filtros de Relatórios | Período e consulta ficam à vista. Categorias, datas, tipo, situação e corte da previsão ficam num painel recolhível. Período personalizado abre o campo inicial. A consulta fecha os filtros e mantém o recorte aplicado. Datas inválidas reabrem a edição. |
| Limites de gastos | Medidor acessível com realizado sólido e previsão hachurada, totais separados e estado textual. Percentuais acima de 100% continuam exatos no texto, com a barra limitada ao espaço disponível. |
| Estados vazios | Componente compartilhado com mensagens contextuais em Resumo, Lançamentos, Agenda, Limites, Investimentos e Relatórios. Uma busca sem resultados tem mensagem própria. |
| Identidade | Ícones dos módulos, fluxos, ações e estados vazios usam a mesma família de traços. Botões de ação e botões de ícone seguem os mesmos tokens de cor, foco e raio. |

## Medição dos filtros de Relatórios

Altura inicial de `#report-filter` no Chromium, zoom padrão, em pixels CSS.

| Largura | RC33 | RC34 | Redução |
|---:|---:|---:|---:|
| 320 px | 672,0 | 166,3 | 75,3% |
| 390 px | 414,0 | 166,3 | 59,8% |
| 1366 px | 251,0 | 175,3 | 30,2% |

## Validação

- 33 etapas do executor passaram, incluindo 15/15 casos focados em 320, 390 e 1366 px, 21/21 regressões focadas da RC33, 62/62 verificações gerais de interface, 49/49 de reflow, 100/100 verificações de contraste e 40/40 testes do gate.
- O axe não apontou violações nas sete telas e nos três diálogos avaliados na candidata. 28 capturas comparativas, em 390 e 1366 px. Testes de toque executados por emulação e sem homologação física.
- Suíte nativa: 12/13. Atualização RC33 → RC34 e abertura offline em loopback aprovadas. O teste de quota do IndexedDB continua registrando commit inesperado no banco descartável. A falha está no diagnóstico e não afeta a contagem do executor local.
- **NO-GO para produção.** Os onze requisitos originais continuam abertos. A main e a produção não foram alteradas.

## Reprodução

```sh
python -m pip install -r requirements-qa.txt
python -m playwright install chromium
python tests/run_checks.py dist-rc34
python gate.py dist-rc34
python tests/native_browser.py /caminho/build-rc33 dist-rc34
python tests/visual_audit.py /caminho/rc33.html dist-rc34/Contas-em-Dia-v1.7.0-RC34-Homologacao.html capturas --axe /caminho/axe.min.js
```

`CED_CHROMIUM` pode indicar um Chromium local. Foi usado Chromium Headless 138 e axe-core 4.11.1. A suíte nativa usa a pasta da RC33 que contém `pwa/`. O gate retorna código 1 enquanto houver critérios de produção pendentes.
