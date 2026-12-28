# R58 — Candidata de campo (28/12/2026)

Base: pacote R55 recebido, commit declarado ff43db2226da302fc7f192744cf3485a8d4f7322, indisponível no GitHub no momento da integração. A main anterior era a7f9d926294d928ae2fd3e5aa04c17744b2f01c5 (R23). A atualização integra o pacote completo R55 e as correções R56–R58, sem reconstrução.

- D01: identidade da ocorrência de receita preserva competência originalmente prevista, mesmo com recebimento tardio.
- D02: previsões de cartão editáveis e convertidas atomicamente em compra, parcelas e fatura, sem segunda despesa; concorrência protegida.
- D03: cálculo de mercado compartilhado usa data de corte e competência do lançamento; edição exclui o próprio registro da prévia.
- D04: favoritos reinicializam tipo/situação conforme data.
- D05: manifesto, versão e lockfile alinhados a R58.
- D06: avisos de sucesso/info no fluxo da página, sem cobrir indicadores; erros continuam visíveis sobre formulários.
- Preservados esquema v3, compatibilidade histórica, valores em centavos e ausência de UI de alunos.

Evidências: npm run check (TypeScript, ESLint, Knip, 93/93 Vitest em 31 arquivos, build); Playwright Chromium 131, 42/42 E2E, inclusive persistência, offline, 8 larguras, compra prevista e favoritos. Três seletores E2E foram tornados inequívocos, e a recorrência passou a conferir diretamente IndexedDB. Diagnóstico de auditoria 27/27 coberto por Vitest, com casos D01/D02 incorporados aos checks existentes.

Não comprovados: testes físicos Android/iOS, TalkBack/VoiceOver, tempo humano real. Não há migração destrutiva do esquema. Ocorrências históricas potencialmente omitidas ou duplicadas não são corrigidas automaticamente para não alterar valores legítimos.

HTML independente: `node scripts/gerar-html-inspecao.mjs /caminho/Contas-em-Dia-R58-INDEPENDENTE.html`; banco isolado, SW desabilitado. A PWA usa build oficial.
