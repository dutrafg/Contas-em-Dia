# Changelog

## 2.0.0-rc.15 — R100 (2026-12-30)

- Acabamento Premium: guia inicial, prioridades da agenda, gráfico de compras e projeção recolhível; categorias com ícones coloridos, seleção animada e movimento reduzido; preservação do seletor nativo.
- PDF Premium V2: três páginas temáticas, gráficos vetoriais de barras e rosca, comparação mensal, tabela de limites e progresso das reservas; visual A4 refinado.
- Complemento PDF: download direto do relatório mensal A4, gráficos vetoriais e paginação automática; impressão antiga mantida como alternativa.

- Fechamento e metas respeitam data de referência; CDB antigo conciliado sem receita ou aporte fictício.
- Vencimento junto ao mês de fechamento, limites vazios simplificados e modal adaptado ao viewport visual.
- Reset transacional com revisão concorrente e cópia preventiva solicitada; mensagens de backup precisas.
- D39–D42, testes R100, banco v3 e regras financeiras preservados.
- Interface Premium aprovada: cinco paletas nos dois temas, hierarquia visual, atalhos da central única, gráficos e layouts responsivos. Preferências de paleta locais, sem migração do banco.

## 2.0.0-rc.14 — R90 (2026-12-29)

- Projeção limitada ao ritmo variável; compromissos conhecidos e faturas sem duplicação.
- Fatura pela data de fechamento, crédito de estorno deduzido cronologicamente por cartão e pagamentos reais preservados.
- Transferência opcional da reserva externa e reposição datada sem receitas artificiais; conciliação do CDB explicada.
- Dashboard, navegação responsiva, detalhes recolhíveis, filtros e notificações simplificados.
- D35–D38 e regressões ampliadas; banco de produção v3, metas, CDI, backup e PWA preservados.
- Homologação física e publicação ainda pendentes.

## 2.0.0-rc.13 — R80

- R71–R79: auditoria Cashew, navegação, painel, lançamento, registros, cartões, metas, trimestre e configurações.
- R80: regressões e homologação; IndexedDB v3 e motores centrais preservados.

## 2.0.0-rc.12 — R70 (2026-12-29)

- R63: saldo e patrimônio em destaque, meta mensal, orientação inicial compacta e central única preservada.
- R64: painel de orçamento por categoria, reutilização do mês anterior, mercado com uma única chave.
- R65: calendário interativo, previsão por compromissos registrados e confirmação com data efetiva.
- R66: alertas determinísticos de limite, vencimento, reserva e meta.
- R67: meta anual automática ou nominal por ano, evolução patrimonial e histórico de aportes.
- R68: comparações equivalentes, compromissos de parcelas futuras e detalhe de gastos.
- R69: ocultação visual, sugestão histórica, aviso de duplicação, relatório nativo para PDF.
- R70: verificações reais, correção de identificação de despesa na agenda, contraste e rótulos acessíveis, HTML isolado.
- Sem publicação. Banco v3, UUIDs, PWA e legado preservados.

## 2.0.0-rc.11 — R62 (2026-12-28)

- Uma central para receitas, despesas, compras parceladas e aportes, sem atalhos duplicados.
- Abertura contextual por tela e aba; prévia de parcelas preservada e edição de registros mantida.
- Remoção de formulários de criação redundantes, diagnóstico D29 e testes reais de navegação.

## 2.0.0-rc.10 — R61 (2026-12-28)

- Novo lançamento global no cabeçalho de tablet/desktop, sem botão duplicado na lateral ou no painel inicial.
- Botão flutuante móvel e ações específicas das telas preservados; E2E verifica unicidade e abertura do formulário.

## 2.0.0-rc.9 — R60 (2026-12-28)

- Barra lateral de tablet/desktop recolhida por padrão, ícones acessíveis e expansão opcional com preferência local.
- Navegação de smartphones e dados financeiros preservados; diagnóstico D28 e teste E2E de alternância.

## 2.0.0-rc.8 — R59 (2026-12-28)

- Central de lançamento: Despesa, Receita e Investir; Mercado permanece categoria com limite próprio.
- Formulário de aporte compartilhado entre a central e Investimentos, com origem da reserva e proteção contra toque duplicado.
- Sem alteração do esquema IndexedDB ou das regras financeiras; diagnóstico D18 ampliado.

## 2.0.0-rc.7 — R56–R58 (2026-12-28)

- Receitas recorrentes identificadas pela competência prevista, preservando o mês seguinte em recebimentos atrasados.
- Conversão atômica de compra prevista no cartão em compra vinculada, parcelas e fatura sem duplicação.
- Regra temporal compartilhada para orçamento de mercado, limpeza do estado de favoritos, manifesto R58 e avisos de confirmação no fluxo da página.
- Preservados os dados históricos, esquema v3 e a retirada da gestão de alunos da R55.
- Testes de regressão e diagnóstico ampliados; homologação física ainda necessária.

## 2.0.0-rc.1 — R02 a R10 (2026-12-27)

- **R02 — Design System e interface:** biblioteca de componentes reutilizáveis (`Button`, `Input`, `Select`, `Badge`, `ProgressBar`, `Modal`, `EmptyState`, `Toast` com ação de desfazer) com áreas de toque >= 44px e contraste WCAG 2.2 AA.
- **R03 — Receitas e reservas:** motor e tela de receitas (salário, personal trainer com cadastro simplificado de alunos, outras), cálculo automático de 10% e 30% sobre recebimentos confirmados e preservação histórica.
- **R04 — Despesas, categorias e mercado:** CRUD completo de despesas (criar, editar, duplicar, excluir com desfazer, pesquisar, filtrar), gestão/arquivamento seguro de categorias e seção dedicada de controle de mercado.
- **R05 — Cartões e faturas:** múltiplos cartões (limite bancário vs pessoal), parcelamento exato sem teto de 12 meses, prévia de faturas futuras, visão por competência vs data da compra, pagamento total/parcial sem duplicação e estorno.
- **R06 — Orçamentos, limites e projeções:** faixas exatas (<=74%, 75–89%, 90–99%, 100%, >100%), simulação pré-confirmação sem ocultar excessos e motor de projeções auditável com proteção de baixa amostragem.
- **R07 — Investimentos e emergência:** CDB Banco Inter (252 dias úteis, IR/IOF regressivos documentados, conciliação real vs estimado, atualização opcional CDI BCB com fallback offline) e proteção/reposição da reserva de emergência separada.
- **R08 — Estatísticas, agenda e dashboard definitivo:** Recharts com carregamento sob demanda (`React.lazy`), gráficos reais sem dados fictícios, agenda financeira e dashboard consolidado.
- **R09 — Estabilidade, segurança e diagnóstico:** backup JSON versionado com checksum FNV-1a, restauração atômica com backup preventivo, exportação CSV, sincronização entre abas (`BroadcastChannel`) e Central de Diagnóstico integrada em banco isolado.
- **R10 — Homologação e limpeza final:** remoção de exports ociosos (0 itens no Knip), 17/17 testes Vitest aprovados (incluindo carga isolada de 100 / 1.000 / 10.000 registros), build PWA validado e pacote de auditoria independente gerado.

## 2.0.0-beta.1 — R01 (2026-12-27)

- Fundação técnica, esquema Dexie v1, tokens CSS Variables, navegação responsiva e PWA básica.

## 2.0.0-rc.3 — R19 a R23 (2026-12-27)

- R19: referência civil por competência, caixa acumulado, reserva pendente sem duplicidade, projeções por dias decorridos.
- R20: vencimento em meses curtos, integridade de despesas de cartão, ranking por perspectiva, limite global pessoal, registro parcial de pagamento, recorrências mensais idempotentes.
- R21: revisão monotônica no mesmo commit das mutações de domínio, validação semântica de backup, proteção de relações, histórico CDI por data, conciliação desatualizada identificada.
- R22: dashboard mobile prioriza limites; navegação, modal e temas; 28 cenários E2E individualizados; novas verificações D15–D18.
- R23: versão, lockfile, documentação, testes, limpeza e build candidata. Ver matriz e evidências para itens não homologados integralmente.
