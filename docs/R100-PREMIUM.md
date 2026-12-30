# Homologação R100 Premium — 30/12/2026

Base: main R90 `97345d93e0457a81a79a5e3e24bbfd5fbf2ec515`. Pacote R100 recuperado e conferido por SHA-256 `78e90340c5f5ddb5e239801388201c5de43339f764d10f80dc3c337a54b204fe`. A camada Premium foi portada ao React/TypeScript, sem copiar código de referências de design ou usar o banco demonstrativo na produção.

| Validação | Resultado |
| --- | --- |
| TypeScript, ESLint, Knip e build Vite | PASS |
| Vitest | 101 PASS / 0 FAIL |
| Playwright, build de produção em HTTP | 56 PASS / 0 FAIL |
| Central de Diagnóstico | 42 PASS / 0 FAIL |
| HTML isolado: seis telas, quatro larguras, dois temas, persistência | 50 PASS / 0 FAIL |
| Atualização real R90 → R100 Premium, mesmo IndexedDB e Service Worker, reabertura offline | 5 PASS / 0 FAIL |
| Comparação de arquivos de domínio, data e hooks com o pacote R100 | Idênticos |
| Homologação física e CDI ao vivo | BLOCKED — não executados nesta rodada |

Os testes utilizaram dados sintéticos e relógio fixado em 26/01/2027. A largura da barra lateral expandida foi preservada em 248px, corrigindo a regressão observada na primeira rodada. As evidências JSON estão em `docs/evidencias/`.

Paletas persistidas localmente, independentes do banco v3. O protótipo HTML de demonstração não foi colocado no ambiente produtivo. Nenhuma alteração de regra financeira adicional à R100 e nenhuma R101 iniciada.
