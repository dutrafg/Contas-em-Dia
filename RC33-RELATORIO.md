# Contas em Dia RC33 — revisão visual

Base desta rodada: HTML RC32 anexado, SHA-256 `5f903ff720f67abb4ca2f5e78fbf8527b381596313c4f6bb62a7ec602d976e38`. O ZIP de fontes RC32 foi recompilado e produziu exatamente esses bytes. Duas compilações da RC33 geraram HTML e arquivos PWA idênticos. HTML RC33 SHA-256 `e856501731d8bbcf927c5035cbfdf4486680aa828e6f2feaec967eaff96ca447`.

## Mudanças

| Item | Implementação |
|---|---|
| Menu mobile | Faixa única com rolagem lateral, texto e ícones. O módulo selecionado continua visível, e os botões são acessíveis por teclado. A barra lateral permanece no desktop. |
| Avisos | O aviso repetido foi removido dos cabeçalhos dos módulos. Os avisos financeiros permanecem no Resumo e os avisos de recuperação mantêm sua apresentação própria. |
| Lançamentos | Busca, Aplicar e Limpar permanecem à mão. Categoria, situação, datas e valor exato abrem em Mais filtros, com a contagem de filtros adicionais ativos. |
| Investimentos | Cadastro e registro de movimento são recolhíveis e exibidos um por vez. Editar abre o formulário e foca o primeiro campo. |
| Ajustes | Quatro grupos expansíveis. Aparência, Avisos, Dados e backup, Sistema e suporte. A tela preserva o estado dos grupos durante as renderizações e ao voltar do diagnóstico. |
| Resumo | O saldo disponível ganhou destaque. Entradas, despesas, aportes e resgates têm bordas semânticas e rótulos independentes. |
| Agenda e identidade | Dia atual e seleção têm marcas distintas. Dias exclusivamente previstos têm borda tracejada, item na legenda e nome acessível. Marca atualizada com um ícone de evolução financeira. |

## Validação

- 32 etapas locais concluídas. 21/21 verificações direcionadas às mudanças em 320, 390 e 1366 px. Interface geral 62/62, reflow 49/49, contraste 100/100 e gate 39/39. No reflow também foi verificado o alcance de cada controle do novo menu rolável, além dos limites horizontais da página.
- 28 capturas comparáveis dos sete módulos. O axe não apontou violações nas sete telas e nos três diálogos avaliados nos dois temas da candidata. Leitor de tela e aparelhos físicos não foram avaliados.
- 12/13 testes nativos foram aprovados. Chromium confirmou atualização RC32 → RC33 e reabertura offline em loopback. O teste nativo de quota do IndexedDB voltou a registrar commit inesperado no banco descartável e segue com falha. A RC33 mantém os 11 critérios originais de produção em aberto.
- A primeira regressão detectou a quebra de linha herdada do menu e a dependência obrigatória de um parâmetro de apresentação não existente no diagnóstico interno. Ambos foram corrigidos. O teste de reflow passou a alcançar individualmente os itens da faixa rolável. Os testes de backup, filtros, investimentos e avisos foram adaptados para interagir com os novos controles.

**Estado: NO-GO para produção.** Nenhuma publicação na main ou em produção. O HTML é uma candidata para homologação local. O ZIP PWA contém os cinco arquivos a servir juntos.

## Reprodução

```sh
python -m pip install -r requirements-qa.txt
python -m playwright install chromium
python tests/run_checks.py dist-rc33
python gate.py dist-rc33
python tests/native_browser.py /caminho/build-rc32 dist-rc33
python tests/visual_audit.py /caminho/rc32.html dist-rc33/Contas-em-Dia-v1.7.0-RC33-Homologacao.html capturas --axe /caminho/axe.min.js
```

A suíte nativa usa a pasta da RC32 que contém `pwa/`. Esta rodada usou Chromium Headless 138, Playwright e axe-core 4.11.1. `CED_CHROMIUM` permite indicar um executável local. Enquanto o gate tiver critérios pendentes, ele retorna código 1.
