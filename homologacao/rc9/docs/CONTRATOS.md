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
