/** Converte o tipo histórico em fluxo de caixa, sempre em centavos inteiros. */
export function cashDelta(item) {
  return item.type === "entrada" ? item.cents : -item.cents;
}

/** Um resgate entra no caixa sem ser classificado como receita externa. */
export function reportedType(item) {
  return item.portfolioEventId && item.type === "entrada"
    ? "resgate"
    : item.type;
}
