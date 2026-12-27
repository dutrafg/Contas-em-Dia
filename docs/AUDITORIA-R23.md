# Contas em Dia 2.0.0-rc.3 — R23 | Auditoria de estabilização
**Parecer: candidata para auditoria independente; não aprovada para produção de forma irrestrita.** Não modificada a main ou Vercel.

## Identidade e recuperação
- Base exclusiva R18: `Contas-em-Dia-2.0.0-rc.2-R18-TUDO.zip`, SHA-256 `cbcf5feb873fc73664d0144db5bf51d5e6c8f8f9c9ab54838f137ab01d3acf1e`.
- Main consultada: 1.6.8, commit `34b93b54298e9bfb5ff728ae79cd8be6bf67a54e`; preservada sem escrita.
- Candidata local: `79f05243eb2bf67516126a86c46f8e78b7ac4fb9`. Build testado: `index-DmrdXtgr.js`, SHA-256 `15c9f640918acfced612354859e0059e66528363bae2215028ad69d46c8dfde0`. Service worker `ac13d90392f0c02fe017bc5de75e2732e85fc6bb8249e11be813a4a9ba2e05c2`.
- Escopo congelado: R19–R23. Nenhuma R24. Os outros projetos não foram modificados.

## Resultados objetivos
| Verificação | Resultado |
|---|---|
| TypeScript strict, ESLint, Knip, build | PASS |
| Vitest (13 arquivos, fake-indexeddb nos testes de banco) | 47 PASS, 0 FAIL |
| Playwright Chromium 158 real por HTTP | 30 PASS, 0 FAIL (28 canônicos + smoke + regressão B14) |
| Central de diagnóstico via interface | Rápido 6/6; Completo 12/12; Auditoria 18/18 |
| Matriz visual | 96 PASS (8 larguras × 6 telas × 2 temas); 36 PNG distintos |
| PWA atualização real R18→R23 | PASS, registro criado pela interface anterior preservado offline |
| Volume em IndexedDB nativo | 100, 1.000, 10.000, 50.000; soma no maior lote 421210000c = 421210000c; backup/restauração real |
| API CDI | HTTP oficial e replay de 1002 registros PASS; browser direto BLOCKED por ERR_EMPTY_RESPONSE |
| Matriz B01–B28 | 20 PASS, 8 WARN; aprovação integral não declarada |

E2E R18 tinha blocos que não realizavam as operações anunciadas. Os testes foram substituídos por verificações individuais da interface, valores e IndexedDB. Houve duas falhas de seleção do elemento de limite nas primeiras execuções; o seletor foi corrigido mantendo o valor esperado e os testes foram reexecutados. Os relatórios JSON contêm resultados reais do build final.

## Correções por revisão e evidências
- R19: 38 testes no marco. Dia civil compartilhado, saldo acumulado, projeção e corte de futuras. Ex.: 60000c × 31/26 = 71538c; R$4.000−R$1.500−R$600 = R$1.900.
- R20: 41 testes no marco. Vencimento fevereiro, CRUD vinculado ao cartão, faturas, ranking, limite global, recorrências idempotentes. Parcelas após fatura paga agora seguem competências distintas.
- R21: 44 testes no marco. Revisão atômica, relações entre entidades, checksum + validação semântica, backup/restauração, CDI e conciliação histórica.
- R22: interface adaptativa, limites prioritários, tema realmente alternado, pagamento parcial/integral pela UI, E2E individualizado e diagnóstico D15–D18.
- R23: 47 testes unitários/integração, 30 E2E e evidências dos três modos. Documentação, limpeza, lockfile, manifesto e revisão consistentes. Sem dados fictícios carregados na produção; somente em contextos isolados.

## Volume e desempenho
O teste nativo grava e lê despesas representativas e compara os centavos com um oráculo independente. No lote de 50.000, mediu 10897 ms de escrita, 3083 ms de leitura, 8.6 ms de agregação. Backup de 19733912 bytes, exportação 10329 ms e restauração 13194 ms por botões reais. A estimativa de heap exposta pelo navegador é quantizada e não é medição física de RAM. Os resultados são do ambiente de teste, não do Galaxy.
CSS gzip 4663 → 4761 bytes; JS inicial 135664 → 142621 bytes (Recharts sob demanda excluído). LCP, INP, CLS e Lighthouse não medidos; não declarado PASS.

## Pendências reais
A matriz registra oito **WARN**, e não aprovação artificial:
- B04: saldo anterior ajustado não é saldo garantido atual; a estimativa de rendimentos pós-conciliação depende de dados bancários/condições.
- B08/B12: o histórico de correções e estornos antigos não possui diário de eventos datado suficiente para reconstrução temporal exata; cortes testados para registros disponíveis.
- B09: fatura paga é protegida, mas transições de fechada sem pagamento não foram exaustivamente homologadas.
- B13/B22: a fonte SGS retornou 1002 pontos e CORS aberto por HTTP direto após corrigir o limite de requisição. A reprodução de dados oficiais via interface persistiu os 1002 pontos; acesso online direto do Chromium foi bloqueado no ambiente. Atualização é manual, não serviço em segundo plano.
- B19: alterações de valor/descrição e exclusão ligadas ao motor testadas; alterar data/forma isoladamente é bloqueado, não refaz o parcelamento.
- B28: gerar, não duplicar, excluir sem reaparecer e encerrar testados. Recorrências de crédito e edição em lote de ocorrências futuras já geradas não homologadas.
- Instalação física Android, teclado virtual, acessibilidade assistiva e medições Lighthouse em campo permanecem BLOCKED. Nenhum teste físico foi simulado.

## Uso e reprodução
Extrair o ZIP, executar `npm ci` e `npm run check`. Servir `dist/` por HTTPS/localhost; para E2E, servidor HTTP local 4174 e `npm run test:e2e`. Scripts de auditoria em `scripts/`, fonte da R18 necessária para reproduzir a migração. Não usar banco real em testes destrutivos. Não publicar até revisão independente e decisão explícita do proprietário.

Fontes oficiais: [SGS 12](https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?hdOidSeriesSelecionadas=12&method=consultarGraficoPorId), [SGS 4389](https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?method=consultarSeries&series=4389), [Receita Federal](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026), [CVM](https://www.gov.br/investidor/pt-br/educacional/publicacoes-educacionais/livros-cvm/livro-top-planejamento-financeiro-pessoal/#page=217). Tributação de 2027 deve ser revalidada conforme regra aplicável.

## Publicação candidata autorizada em 27/12/2026
- Preservação do histórico Git com referência `recovery-v1.6.8-20261227` para 34b93b54298e9bfb5ff728ae79cd8be6bf67a54e.
- R23 utiliza banco distinto e não apaga nem importa o localStorage de 1.6.8. Rota `/legado/index.html` mantém acesso ao aplicativo anterior no mesmo domínio; desativa somente seu registro de Service Worker.
- Rebuild: TypeScript, ESLint, Knip, 47 Vitest PASS; JS principal idêntico ao pacote R23 (SHA-256 acima). Regressão direcionada: 8 testes Chromium PASS, incluindo recuperação do localStorage anterior (valor fictício 12.500 centavos preservado), instalação/cache, backup, offline, concorrência e consistência.
- Oito WARN permanecem. Homologação irrestrita não declarada. Não há migração automática de lançamentos de 2026 para 2027. Não limpar dados do site.
