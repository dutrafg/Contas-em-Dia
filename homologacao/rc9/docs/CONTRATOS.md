# Contratos do checkpoint

| Operação | Semântica |
|---|---|
| Disponível hoje | Caixa acumulado até a data, inclusive, com itens realizados |
| Saldo realizado total | Todos os realizados, inclusive itens registrados com data futura |
| Projeção | Caixa acumulado até a data, inclusive, com realizados e previstos |
| Movimento do mês | Receitas, despesas e aportes realizados no mês civil, inclusive realizados datados após hoje |
| Abertura e fechamento | Caixa realizado antes do primeiro dia do mês e até o último dia do mês, respectivamente |
| Gasto por categoria | Despesa realizada no mês. Aporte tem subtotal próprio |
| Soma por tipo | Soma os estados presentes no conjunto fornecido pelo chamador |
| Valores | De 1 a 99.999.999.900 centavos por lançamento. Bruto total de até 1.000.000.000.000.000 centavos e até 100 mil lançamentos no esquema v1 |
| Entrada | Campo numérico normalizado pelo navegador. O parser aceita a representação canônica com ponto e até duas casas e rejeita expoentes e arredondamento implícito |
| Datas | Calendário civil local, anos 0100 a 9999. Saldo negativo é possível após aplicar o sinal do tipo |
| Investimentos | O registro existente é um aporte e reduz o caixa uma vez. Posição pré-existente, resgate e rendimento aguardam P5 |

O limite bruto garante a precisão de qualquer subtotal de um subconjunto em Number. O oráculo avalia as regras em BigInt com filtros independentes. A regressão de formatação testa a faixa aceita pela função, que é maior que o limite bruto do esquema.

## Relatórios da linha candidata RC11

- Uma consulta lê uma revisão persistida em uma transação de leitura. Filtros e downloads ficam vinculados a essa mesma revisão até a próxima consulta. O modelo não grava no livro.
- O intervalo inicial/final é inclusivo. Caixa realizado e categorias de despesas são globais para o período. Os filtros de categoria, tipo e situação afetam a tabela, o CSV e os subtotais filtrados. A projeção usa todos os lançamentos acumulados até o corte inclusivo, inclusive anteriores ao período exibido. Dias sem movimento mantêm o saldo anterior.
- CSV UTF-8 com BOM, ponto e vírgula, datas ISO, fluxo decimal com vírgula e sinal de caixa. Exporta somente lançamentos filtrados. Textos são delimitados por aspas, com aspas internas duplicadas. Prefixo apóstrofo neutraliza células que podem iniciar fórmula; eventual reimportação deverá tratar deliberadamente a representação. Esta versão não importa CSV de relatórios.
- PDF A4 local com revisão, versão, período, filtros, corte, categorias e lançamentos opcionais. A biblioteca jsPDF 4.2.1 (MIT) está fixada no lockfile e incorporada ao HTML único. Emissão vetorial de texto e linhas sem passagem de HTML arbitrário, sem CDN e sem chamadas de rede. Subconjuntos locais de Noto Sans Regular e Bold, sob SIL OFL 1.1, cobrem português e caracteres latinos; conjuntos complexos de Unicode e outros leitores estão fora da comprovação atual.

## Orçamento RC12

O limite mensal usa o mês civil da data local. A semana vai de segunda a domingo e inclui as duas pontas mesmo ao cruzar mês/ano. O consumo inclui apenas despesas realizadas. Previsto fica separado e o restante é limite menos consumo, inclusive negativo. Zero ou valor semanal vazio desabilitam o teto. O histórico independente do teto lista despesas realizadas dos três meses mais recentes. Os tetos semanais usam IDs estáveis em weeklyLimitCentsById, um campo opcional no schema v1. A remoção de um teto mensal pela interface também remove o semanal associado. Renomear mantém o ID, o histórico e o teto. O mesmo mês/semana conserva os marcadores de aviso já emitidos após fechar e reabrir o app.

## Compatibilidade 1.6.8

A migração usa a chave localStorage da mesma origem somente se ainda não existir estado transacional. O original permanece intocado. O teste cria lançamentos, parcelas e série na build histórica e compara todos os campos preexistentes após importar na RC12 e reabrir. O rollback para a build histórica na mesma origem abre o estado original, sem alterações posteriores da candidata. Exporte o estado atual antes de decidir sobre migração em direção inversa. Sistemas anteriores não divulgam os tetos semanais; o rollback não equivale à edição com suporte completo dessas extensões.

O PDF identifica caracteres fora da fonte com seu ponto de código, por exemplo [U+1F9EA], e inclui aviso quando há substituição. O CSV retém o texto em UTF-8.

## Carteira RC13

O schema de backup v1 aceita um sublivro opcional portfolio.version 1. Posição inicial e rendimento realizado aumentam a posição sem tocar no caixa. Aporte vincula uma saída de caixa do tipo investimento. Resgate líquido vincula uma entrada de caixa identificada separadamente de receita externa no relatório. Cada transferência tem duas partes, gravadas juntas na mesma revisão. Alterações são transacionais, sujeitas a revisão concorrente, validação de vínculo e histórico de desfazer já existente no repositório. A posição não pode ficar negativa em nenhum ponto da ordenação por data e ordem de registro no mesmo dia. A meta é referência de planejamento e não aumenta o patrimônio.

Aportes legados permanecem no histórico de caixa. Não são migrados automaticamente para posições patrimoniais porque a origem já consolidada é desconhecida. Para início do acompanhamento, registre o saldo da posição na data. O rótulo CDB 100% CDI é uma descrição manual. Não há cálculo de CDI, IR, IOF, taxas estimadas ou conexão bancária. O valor de resgate registrado é o líquido.
