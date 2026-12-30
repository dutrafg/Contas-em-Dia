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

## Complemento de relatório PDF

- Download direto em Estatística, competência selecionada, arquivo A4 vetorial com fechamento, fluxo de caixa, meta, investimentos e orçamento.
- Impressão anterior permanece como alternativa; opção bloqueada quando os valores estão ocultos. Nenhuma migração ou alteração de regra financeira.
- jsPDF 4.2.1 (MIT), importação sob demanda, incluído no cache offline da PWA. Testes: TypeScript, ESLint, Knip e build PASS; 101 Vitest PASS; 56 Playwright PASS; diagnóstico 42 PASS incluindo D32 com verificação dos centavos e assinatura PDF; HTML isolado mobile offline PASS.
- PDF sintético extraído e renderizado em duas páginas A4; teste com 85 categorias verifica paginação. Homologação física e compartilhamento nativo não realizados.

## Refinamento PDF Premium V2

- Relatório A4 de três páginas temáticas, com paleta própria, gráfico vetorial de barras e rosca, comparação mensal, tabela com uso de limites sem redefinir faixas do motor, e progresso das metas. Paginação adicional automática e nomes completos nas tabelas.
- Sem alterações em domínio financeiro, IndexedDB, backups, dependências, PWA ou CSS. Dados sintéticos do exemplo não entram na aplicação.
- PASS: TypeScript, ESLint, Knip e produção; Vitest 101/101 (PDF com 85 categorias, vazio, meta acima de 100% e agrupamento de categorias); Playwright 56/56, diagnóstico 42/42; HTML isolado mobile 390px gerou PDF com rede desligada e bloqueou download no modo privacidade.
- PASS: inspeção renderizada das três páginas do exemplo preenchido e das três páginas do PDF sem dados, formato A4; não foram observados cortes ou sobreposições.
- WARN: HTML isolado agrega o JavaScript em um único bundle de inspeção (aviso de tamanho do Vite); o build PWA mantém a divisão de código.
- BLOCKED: homologação física Android/iOS e impressão em impressora real não executadas.
