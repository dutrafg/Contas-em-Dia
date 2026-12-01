// Converte centavos em reais somente na fronteira de exibição.
export const value = (item) => item.cents / 100;

// Retorna lançamentos confirmados, excluindo previsões futuras.
export const realized = (data) =>
  data.items.filter((item) => item.status === "realizado");

// Soma valores inteiros para evitar resíduos de ponto flutuante nos saldos.
export function balanceCents(data) {
  return realized(data).reduce(
    (total, item) =>
      total + (item.type === "entrada" ? item.cents : -item.cents),
    0,
  );
}

// Mantém compatibilidade com a interface devolvendo reais após a soma exata.
export const balance = (data) => balanceCents(data) / 100;

// Soma centavos de um tipo de lançamento no mês solicitado.
export function sumCents(data, type, month, items = data.items) {
  return items
    .filter((item) => item.type === type && item.date.startsWith(month))
    .reduce((total, item) => total + item.cents, 0);
}

// Devolve o total mensal em reais depois de somar centavos inteiros.
export const sum = (data, type, month, items = data.items) =>
  sumCents(data, type, month, items) / 100;

// Soma centavos pagos de uma categoria sem converter para ponto flutuante.
export function usedCents(data, category, month) {
  return data.items
    .filter(
      (item) =>
        item.status === "realizado" &&
        item.type === "saida" &&
        item.category === category &&
        item.date.startsWith(month),
    )
    .reduce((total, item) => total + item.cents, 0);
}

// Mantém o acompanhamento existente, expondo o resultado em reais.
export const used = (data, category, month) =>
  usedCents(data, category, month) / 100;

// Calcula o saldo realizado até o dia escolhido sem misturar previsões.
export function availableTodayCents(data, date) {
  return data.items
    .filter((item) => item.status === "realizado" && item.date <= date)
    .reduce(
      (total, item) =>
        total + (item.type === "entrada" ? item.cents : -item.cents),
      0,
    );
}

// Devolve o saldo disponível em reais depois de aplicar o filtro de data.
export const availableToday = (data, date) =>
  availableTodayCents(data, date) / 100;

// Projeta centavos até uma data, incluindo movimentos realizados e previstos.
export function projectedBalanceCents(data, date) {
  return data.items
    .filter((item) => item.date <= date)
    .reduce(
      (total, item) =>
        total + (item.type === "entrada" ? item.cents : -item.cents),
      0,
    );
}

// Devolve a projeção em reais depois de somar centavos inteiros.
export const projectedBalance = (data, date) =>
  projectedBalanceCents(data, date) / 100;
