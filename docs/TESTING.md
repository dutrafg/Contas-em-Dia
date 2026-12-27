# Testes R23
- `npm run check`: TypeScript strict em ambos projetos, lint, Knip, Vitest, build.
- `npm run test:e2e`: 28 casos separados + smoke, Chromium em servidor HTTP local real. O relógio do browser é fixado em 26/01/2027 para referências reprodutíveis. O resultado de cada teste está no relatório JSON.
- `scripts/homologar-browser-r23.py`: três modos do Diagnóstico por interface, capturas de claro/escuro, 8 larguras × 6 telas × 2 temas, upgrade PWA real R18→R23 com registro preservado e consulta offline.
- `scripts/volume-r23.py`: IndexedDB nativo em contexto isolado, 100/1k/10k/50k despesas sintéticas, cálculo independente e backup/restauração via interface.
- Vitest usa fake-indexeddb; não confundir com Chromium nativo. Teste de servidor SGS mocka a fronteira HTTP e não comprova CORS vivo. Métricas físicas, Lighthouse e teclado virtual não são inferidos.
- Os resultados empíricos, falhas iniciais, reexecuções e limitações estão nos artefatos R23. A homologação definitiva depende de toda a matriz B01–B28.
