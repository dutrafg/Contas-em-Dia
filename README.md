# Contas em Dia 2.0 — Edição 2027

**2.0.0-rc.3 · R23 — candidata para auditoria independente.**

Aplicativo local-first de finanças pessoais. Base R18 (pacote original), sem retorno à arquitetura 1.6.8. Candidata autorizada para testes em campo; homologação definitiva pendente (20 PASS, 8 WARN em B01–B28).

## Executar

- Node.js e npm compatíveis com Vite 5. Instalar com `npm ci`.
- Desenvolvimento: `npm run dev`.
- Candidato: `npm run build`, seguido de `npm run preview`.
- Para instalar a PWA, hospedar `dist/` por HTTPS ou localhost. O HTML isolado não é um substituto para a PWA.
- `npm run check` executa TypeScript strict dos projetos, ESLint, Knip, Vitest e build.
- E2E: executar servidor apontando a `dist/` em porta 4174 (ex.: `python -m http.server 4174 --directory dist`), instalar Chromium do Playwright ou ajustar `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, executar `npm run test:e2e`.
- Auditoria visual/diagnóstico e volume: scripts Python em `scripts/`, dependem de Playwright Python e Chromium. A migração utiliza a pasta `../r18-dist` extraída do ZIP original. Não apontar os scripts de volume para dados reais.
- Não importar dados de teste em produção. Os backups JSON contêm os dados financeiros informados pelo usuário: guardar localmente e não compartilhar publicamente.

## Arquitetura

React / TypeScript / Vite / Tailwind / CSS Variables; Dexie + IndexedDB; Zod; Recharts sob demanda; Workbox PWA; Vitest, Playwright, ESLint, Prettier e Knip. Consulte `docs/` para regras e limitações.

## Continuidade

Preservar o banco IndexedDB v2, UUIDs e backup. O ponto de partida está identificado pelos SHA-256 do pacote original e pela referência da main no relatório R23. Não publicar sem aprovação.

## Recuperação da versão 1.6.8

O banco da edição 2027 é separado. A versão anterior armazenava dados no localStorage; não importamos nem apagamos esses dados automaticamente. No mesmo domínio, abra `/legado/index.html` para consultar e exportar o backup da versão anterior. Referência de recuperação: `recovery-v1.6.8-20261227` (34b93b54298e9bfb5ff728ae79cd8be6bf67a54e). Não apague os dados do site. O relatório de auditoria descreve as oito limitações não resolvidas; a publicação é candidata de campo, não homologação integral.
