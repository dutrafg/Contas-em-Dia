# Regras Financeiras — Edição 2027

## Linha de base

- Início oficial do acompanhamento: **01/01/2027** (`DATA_INICIO_EDICAO_2027 = '2027-01-01'`).
- Todos os indicadores patrimoniais iniciam em **R$ 0,00** sem importação automática de saldo anterior.

## Precisão monetária (`src/domain/finance/money.ts`)

- Todos os valores monetários são armazenados e calculados em **centavos inteiros** (`Centavos = number`, validado com `Number.isSafeInteger`).
- **Percentuais de reserva:** arredondamento explícito half-up (`Math.round((baseCentavos * percentual) / 100)`).
  - Salário principal: **10%** (ex.: R$ 3.000,00 → R$ 300,00).
  - Recebimentos de personal trainer: **30%** (ex.: R$ 500,00 → R$ 150,00).
  - Percentuais são gravados em cada receita (`percentualReservaAplicado`) para não alterar registros históricos em mudanças futuras.
- **Parcelamentos (`dividirParcelasExatas`):** divisão inteira por `Math.floor(total / n)` com distribuição do resto em centavos nas primeiras parcelas, garantindo soma exata igual ao total da compra e sem limite artificial de 12 parcelas.

## Calendário brasileiro (`src/domain/finance/date.ts`)

- Datas financeiras são armazenadas como strings civis `YYYY-MM-DD` e competências como `YYYY-MM`.
- Formatação (`DD/MM/AAAA`) e deslocamento de meses operam sobre ano/mês/dia inteiros, evitando deslocamentos de data por fusos UTC.

## RC.3 — regras de corte e perspectivas

- Referência realizada = mínimo entre data civil do dispositivo e fim da competência. Mês futuro não transforma registros futuros em realizados.
- Caixa acumulado = receitas efetivamente recebidas − despesas diretas pagas − pagamentos de faturas − aportes + resgates líquidos + transferências externas da reserva de emergência − reposições externas registradas. Compra parcelada não sai do caixa antes do pagamento.
- Reserva pendente acumulada = máximo de zero e obrigação das receitas recebidas menos aportes efetivados. O aporte não é debitado novamente como reserva. O saldo livre apresentado no dashboard desconta também despesas previstas/vencidas e o saldo das faturas devidas até a competência, sem debitar novamente pagamentos. A classificação de aportes extras como cumprimento acumulado é a política conservada da R18.
- R90: a projeção extrapola somente despesas diretas variáveis pagas (ao menos 5 dias e 2 registros variáveis). Despesas fixas, faturas e compromissos conhecidos entram uma única vez; despesas variáveis previstas já registradas reduzem a parcela adicional estimada. Dashboard e agenda usam o mesmo horizonte. Não é previsão garantida.
- Perspectivas de cartões: compra integral na data da compra; parcelas pela competência de fechamento; pagamento por data de caixa. Mercado utiliza o registro de consumo (inclusive crédito) e os limites pessoais são independentes do limite bancário.
- R90: a competência depende da data da compra, não do pagamento. O dia de fechamento é inclusivo no aplicativo; conferir o ciclo no banco. Estorno de compra já paga gera crédito que é aplicado cronologicamente às faturas posteriores do mesmo cartão, respeitando o corte temporal. Crédito não é receita nem pagamento fictício; o histórico de pagamentos permanece bruto.
- R90: saldo de CDB preexistente é atualizado por conciliação (sem aporte fictício). Saldo inicial de caixa permanece zero em 2027; uma retirada de reserva externa pode entrar no caixa quando explicitamente marcada como transferência, e reposição correspondente sai do caixa, sem alterar receita ou metas. Para reserva vinculada ao CDB, usar resgate real. Campos opcionais preservam backups antigos.
- Fechamento/vencimento: dia desejado preservado, ajustado ao último dia de meses curtos. Quando dia configurado de vencimento < fechamento, vencimento no mês seguinte, mesmo que ambos sejam truncados ao mesmo dia.
- Recorrências geram valores previstos, nunca pagos automaticamente. Alteração do modelo só modifica ocorrências ainda não geradas; uma ocorrência já gerada pode ser alterada/excluída pelo fluxo normal de despesas. Geração manual do mês, idempotente.
- Conciliação: saldo confirmado apenas na própria data; saldo posterior ajustado por movimentações líquidas ou brutas conforme a natureza. Rendimentos pós-conciliação não são inventados. Série CDI diária SGS 12; anual SGS 4389. Lacunas geram marcação de estimativa; taxa anual manual é aproximação com base 252 dias úteis. Feriados oficiais e condição exata de liquidação não homologados. IR progressivo por prazo (22,5%, 20%, 17,5%, 15%), IOF de 1 a 29 dias sobre rendimentos, IR após IOF. Premissas consultadas em 27/12/2026; regras futuras devem ser revalidadas.
- Fontes oficiais: [SGS CDI diário](https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?hdOidSeriesSelecionadas=12&method=consultarGraficoPorId), [SGS CDI anual](https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?method=consultarSeries&series=4389), [Receita Federal, tributação 2026](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026), [CVM, IOF e IR](https://www.gov.br/investidor/pt-br/educacional/publicacoes-educacionais/livros-cvm/livro-top-planejamento-financeiro-pessoal/#page=217).

A consulta diária do SGS por `/ultimos/1000` foi rejeitada (HTTP 400; limite da série de 20 valores), corrigida para intervalo explícito de datas. Primeira carga: quatro anos de dados; seguintes: desde sete dias antes do último registro, com limite de quatro anos e união por data. No HTTP real de 27/12/2026, 1002 registros retornados entre 27/12/2022 e 23/12/2026. A atualização é acionada pelo usuário, sem coleta de dados financeiros.
