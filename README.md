# Contas em Dia 2.0 — Edição 2027

**2.0.0-rc.15 · R100 — candidata para homologação física.**

Aplicativo local-first de finanças pessoais. Base publicada R90 (97345d93e0457a81a79a5e3e24bbfd5fbf2ec515). Consolidação de orçamento, metas, agenda, alertas, comparações, privacidade visual e relatório de 2027. Homologação física pendente.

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

Preservar o banco IndexedDB v3, UUIDs e backup. A R100 mantém o esquema IndexedDB v3; metas nominais anuais e movimentações externas de reserva são campos opcionais e backups anteriores continuam compatíveis. Não publicar sem aprovação.

## Recuperação da versão 1.6.8

O banco da edição 2027 é separado. A versão anterior armazenava dados no localStorage; não importamos nem apagamos esses dados automaticamente. No mesmo domínio, abra `/legado/index.html` para consultar e exportar o backup da versão anterior. Referência de recuperação: `recovery-v1.6.8-20261227` (34b93b54298e9bfb5ff728ae79cd8be6bf67a54e). Não apague os dados do site. A publicação é candidata de campo, não homologação física integral.
