var value = (item) => item.cents / 100;
var realized = (data) =>
  data.items.filter((item) => item.status === "realizado");

// O teto bruto do esquema v1 garante a exatidão de qualquer subtotal e cancelamento.
function scanLedger(items, visit) {
  let gross = 0;
  // Vários lançamentos consecutivos podem compartilhar a mesma data civil.
  let validatedDate = Symbol();
  for (const item of items) {
    if (
      !item ||
      !Number.isSafeInteger(item.cents) ||
      item.cents <= 0 ||
      item.cents > MAX_ITEM_CENTS ||
      !TYPES.has(item.type) ||
      !STATUSES.has(item.status) ||
      (item.date !== validatedDate && !isISODate(item.date))
    ) {
      throw Error("Lançamento inválido no cálculo financeiro");
    }
    validatedDate = item.date;
    gross += item.cents;
    if (gross > MAX_GROSS_CENTS)
      throw Error("Total bruto acima do limite de precisão monetária");
    visit(item, item.type === "entrada" ? item.cents : -item.cents);
  }
}

// Saldo realizado de todo o histórico, inclusive registros datados no futuro.
function balanceCents(data) {
  let balance = 0;
  scanLedger(data.items, (item, delta) => {
    if (item.status === "realizado") balance += delta;
  });
  return balance;
}
var balance = (data) => balanceCents(data) / 100;

// Soma por tipo, incluindo os estados presentes no recorte fornecido pelo chamador.
function sumCents(data, type, month, items = data.items) {
  if (!TYPES.has(type) || !isISODate(month + "-01"))
    throw Error("Filtro financeiro inválido");
  let total = 0;
  scanLedger(items, (item) => {
    if (item.type === type && item.date.slice(0, 7) === month)
      total += item.cents;
  });
  return total;
}
var sum = (data, type, month, items = data.items) =>
  sumCents(data, type, month, items) / 100;

// Compartilha a semântica do índice exibido no orçamento e usado pelos alertas.
function usedCents(data, category, month) {
  return monthlyExpenseIndex(data, month).get(category) ?? 0;
}
var used = (data, category, month) => usedCents(data, category, month) / 100;

// Consulta pontual com a mesma regra do resumo.
function availableTodayCents(data, date) {
  return financialSnapshot(data, date, String(date).slice(0, 7)).available;
}
var availableToday = (data, date) => availableTodayCents(data, date) / 100;

// A projeção inclui realizados e previstos até a data, inclusive.
function projectedBalanceCents(data, date) {
  return financialSnapshot(data, date, String(date).slice(0, 7)).projected;
}
var projectedBalance = (data, date) => projectedBalanceCents(data, date) / 100;

// Consolida o mês civil. Aportes reduzem caixa e têm subtotal próprio.
function financialSnapshot(data, date, month, forecastDate = date) {
  if (
    !isISODate(date) ||
    !isISODate(forecastDate) ||
    !isISODate(month + "-01")
  ) {
    throw Error("Período financeiro inválido");
  }
  return financialRange(data, date, month + "-01", month + "-31", forecastDate);
}

// A mesma consolidação alimenta resumo e relatórios. O fim do mês pode ser uma
// sentinela lexicográfica porque scanLedger valida as datas de cada registro.
function financialRange(data, date, firstDay, lastDay, forecastDate, onPeriod) {
  const snapshot = {
    available: 0,
    projected: 0,
    opening: 0,
    closing: 0,
    entrada: 0,
    saida: 0,
    investimento: 0,
    resgate: 0,
    categories: new Map(),
  };
  scanLedger(data.items, (item, delta) => {
    if (item.date <= forecastDate) snapshot.projected += delta;
    const within = item.date >= firstDay && item.date <= lastDay;
    if (within && onPeriod) onPeriod(item, delta);
    if (item.status !== "realizado") return;
    if (item.date <= date) snapshot.available += delta;
    if (item.date < firstDay) snapshot.opening += delta;
    if (!within) return;
    snapshot[reportedType(item)] += item.cents;
    addMonthlyExpense(snapshot.categories, item);
  });
  snapshot.closing =
    snapshot.opening +
    snapshot.entrada -
    snapshot.saida -
    snapshot.investimento +
    snapshot.resgate;
  return snapshot;
}

// Despesa realizada por categoria. Aportes têm subtotal separado no resumo.
function addMonthlyExpense(totals, item) {
  if (item.type === "saida") {
    totals.set(item.category, (totals.get(item.category) ?? 0) + item.cents);
  }
}

// Evita converter o valor fracionário em ponto flutuante, inclusive perto de MAX_SAFE_INTEGER.
function formatCents(cents) {
  if (!Number.isSafeInteger(cents)) return "Valor inválido";
  const signed = BigInt(cents);
  const absolute = signed < 0n ? -signed : signed;
  const whole = signed / 100n;
  const fraction = String(absolute % 100n).padStart(2, "0");
  const signedWhole = signed < 0n && whole === 0n ? -0 : whole;
  return currencyFormatter
    .formatToParts(signedWhole)
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
}

// Indexa apenas despesas realizadas no mês, em uma passagem pelo histórico.
function monthlyExpenseIndex(data, month) {
  if (!isISODate(month + "-01")) throw Error("Período financeiro inválido");
  const totals = new Map();
  scanLedger(data.items, (item) => {
    if (item.status === "realizado" && item.date.slice(0, 7) === month) {
      addMonthlyExpense(totals, item);
    }
  });
  return totals;
}

// Um resgate é entrada de caixa, porém pertence à categoria contábil de transferência.
function reportedType(item) {
  return item.portfolioEventId && item.type === "entrada"
    ? "resgate"
    : item.type;
}
