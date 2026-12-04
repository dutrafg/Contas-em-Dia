# Contas em Dia RC40 — candidata local

`python build.py dist` gera o HTML único e os cinco arquivos do PWA. O runtime é compilado de `src/domain/` e `src/parts/`. As folhas de estilo em `src/styles/` entram na ordem numérica. Consulte `RC40-RELATORIO.md` para mudanças, testes e pendências.

`python tests/run_checks.py dist-novo` executa as regressões locais. `python gate.py dist-novo` verifica os resultados. A RC40 mantém o gate de produção em NO-GO.

Módulos ES autônomos: `src/domain/finance.mjs` e `src/domain/history.mjs`. O build inline preserva as declarações sem imports de rede.
