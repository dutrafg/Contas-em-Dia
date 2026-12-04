// Domínio financeiro puro. Sem DOM, armazenamento, relógio ou rede.
export function cashDelta(item) { return item.type === "entrada" ? item.cents : -item.cents; }
export function reportedType(item) { return item.portfolioEventId && item.type === "entrada" ? "resgate" : item.type; }
export function movementKinds(items) {
  let income=false, expense=false;
  for (const item of items) { if (cashDelta(item)>0) income=true; else expense=true; }
  return {income,expense};
}
export const MAX_ITEM_CENTS = 99_999_999_900;
export const MAX_GROSS_CENTS = 1_000_000_000_000_000;
export const TYPES = /* @__PURE__ */ new Set(["entrada", "saida", "investimento"]);
export const STATUSES = /* @__PURE__ */ new Set(["previsto", "realizado"]);
export const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export function isISODate(value2) {
  if (typeof value2 !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value2))
    return false;
  const year = Number(value2.slice(0, 4)),
    month3 = Number(value2.slice(5, 7)),
    day = Number(value2.slice(8, 10));
  // Mantém o intervalo aceito pelo esquema legado (100–9999).
  if (year < 100 || month3 < 1 || month3 > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    day <=
    (month3 === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month3) ? 30 : 31)
  );
}

// O teto bruto do esquema v1 garante a exatidão de qualquer subtotal e cancelamento.
export function scanLedger(items, visit) {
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
    visit(item, cashDelta(item));
  }
}

// Saldo realizado de todo o histórico, inclusive registros datados no futuro.
export function balanceCents(data) {
  let balance = 0;
  scanLedger(data.items, (item, delta) => {
    if (item.status === "realizado") balance += delta;
  });
  return balance;
}
export const balance = (data) => balanceCents(data) / 100;

// Soma por tipo, incluindo os estados presentes no recorte fornecido pelo chamador.
export function sumCents(data, type, month, items = data.items) {
  if (!TYPES.has(type) || !isISODate(month + "-01"))
    throw Error("Filtro financeiro inválido");
  let total = 0;
  scanLedger(items, (item) => {
    if (item.type === type && item.date.slice(0, 7) === month)
      total += item.cents;
  });
  return total;
}
export const sum = (data, type, month, items = data.items) =>
  sumCents(data, type, month, items) / 100;

// Compartilha a semântica do índice exibido no orçamento e usado pelos alertas.
export function usedCents(data, category, month) {
  return monthlyExpenseIndex(data, month).get(category) ?? 0;
}
export const used = (data, category, month) => usedCents(data, category, month) / 100;

// Consulta pontual com a mesma regra do resumo.
export function availableTodayCents(data, date) {
  return financialSnapshot(data, date, String(date).slice(0, 7)).available;
}
export const availableToday = (data, date) => availableTodayCents(data, date) / 100;

// A projeção inclui realizados e previstos até a data, inclusive.
export function projectedBalanceCents(data, date) {
  return financialSnapshot(data, date, String(date).slice(0, 7)).projected;
}
export const projectedBalance = (data, date) => projectedBalanceCents(data, date) / 100;

// Mesmos grupos para Agenda, Resumo e Relatórios, com valores em centavos.
export function movementTotals() {
  return { entrada: 0, saida: 0, investimento: 0, resgate: 0 };
}

// Consolida o mês civil. Aportes reduzem caixa e têm subtotal próprio.
export function financialSnapshot(data, date, month, forecastDate = date, onPeriod) {
  if (
    !isISODate(date) ||
    !isISODate(forecastDate) ||
    !isISODate(month + "-01")
  ) {
    throw Error("Período financeiro inválido");
  }
  return financialRange(data, date, month + "-01", month + "-31", forecastDate, onPeriod);
}

// A mesma consolidação alimenta resumo e relatórios. O fim do mês pode ser uma
// sentinela lexicográfica porque scanLedger valida as datas de cada registro.
export function financialRange(data, date, firstDay, lastDay, forecastDate, onPeriod) {
  const snapshot = {
    available: 0,
    projected: 0,
    opening: 0,
    closing: 0,
    ...movementTotals(),
    planned: movementTotals(),
    plannedCount: 0,
    categories: new Map(),
  };
  scanLedger(data.items, (item, delta) => {
    if (item.date <= forecastDate) snapshot.projected += delta;
    const within = item.date >= firstDay && item.date <= lastDay;
    if (within && onPeriod) onPeriod(item, delta);
    if (item.status !== "realizado") {
      if (within) {
        snapshot.planned[reportedType(item)] += item.cents;
        snapshot.plannedCount++;
      }
      return;
    }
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
export function addMonthlyExpense(totals, item) {
  if (item.type === "saida") {
    totals.set(item.category, (totals.get(item.category) ?? 0) + item.cents);
  }
}

// Evita converter o valor fracionário em ponto flutuante, inclusive perto de MAX_SAFE_INTEGER.
export function formatCents(cents) {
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
export function monthlyExpenseIndex(data, month) {
  if (!isISODate(month + "-01")) throw Error("Período financeiro inválido");
  const totals = new Map();
  scanLedger(data.items, (item) => {
    if (item.status === "realizado" && item.date.slice(0, 7) === month) {
      addMonthlyExpense(totals, item);
    }
  });
  return totals;
}


// Modelos de apresentação independentes do DOM; não alteram o livro financeiro.
export function plannedOverview(items, date, limit = 5) {
  if (!isISODate(date) || !Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("Consulta de compromissos inválida");
  const overdue = [], upcoming = [];
  let overdueCount = 0, upcomingCount = 0;
  for (const item of items) {
    if (item.status !== "previsto") continue;
    const late = item.date < date;
    const list = late ? overdue : upcoming;
    if (late) overdueCount++; else upcomingCount++;
    // Mantém só os primeiros N registros, em ordem estável, sem ordenar a base inteira.
    const index = list.findIndex(x => x.date > item.date);
    if (index >= 0) list.splice(index, 0, item);
    else if (list.length < limit) list.push(item);
    if (list.length > limit) list.pop();
  }
  return {overdue, upcoming, overdueCount, upcomingCount};
}
export function calendarMonthModel(items, month) {
  if (!isISODate(month + "-01")) throw Error("Mês inválido");
  const byDate = new Map();
  let realizedCount = 0, plannedCount = 0;
  for (const item of items) {
    if (!item.date.startsWith(month)) continue;
    if (!byDate.has(item.date)) byDate.set(item.date, []);
    byDate.get(item.date).push(item);
    if (item.status === "previsto") plannedCount++; else realizedCount++;
  }
  return {byDate, realizedCount, plannedCount};
}
export function dayMovementSummary(items) {
  const realized = movementTotals(), planned = movementTotals();
  let realizedNet = 0, plannedNet = 0;
  for (const item of items) {
    if (item.status === "previsto") { planned[reportedType(item)] += item.cents; plannedNet += cashDelta(item); }
    else { realized[reportedType(item)] += item.cents; realizedNet += cashDelta(item); }
  }
  return {realized, planned, realizedNet, plannedNet};
}

// Consulta de lançamentos: filtros combináveis, ordenação estável e sem mutação.
export function entrySearchModel(items, filter, query, exactCents = null, requestedPage = 0) {
  // O português usa o mapeamento Unicode padrão de caixa. Evita resolver a locale a cada registro.
  const key = value => {
    const text = String(value || "");
    return /^[\x00-\x7f]*$/.test(text) ? text.toLowerCase() : text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  };
  const term = key(query.text);
  // Datas do esquema são ISO YYYY-MM-DD: comparação lexical é cronológica.
  const matching = items.filter(item => {
    const type = reportedType(item);
    return (filter === "todos" || type === filter || (filter === "previsto" && item.status === "previsto")) &&
      (!query.category || item.category === query.category) && (!query.status || item.status === query.status) &&
      (!query.first || item.date >= query.first) && (!query.last || item.date <= query.last) &&
      (exactCents === null || item.cents === exactCents) &&
      (!term || key(item.title + " " + item.category + " " + (item.notes || "") + " " + (type === "resgate" ? "resgate" : "")).includes(term));
  }).sort((a,b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const pages = Math.max(1, Math.ceil(matching.length / 50));
  const page = Math.max(0, Math.min(Number.isInteger(requestedPage) ? requestedPage : 0, pages - 1));
  return {count:matching.length, page, pages, records:matching.slice(page*50,page*50+50), advancedCount:[query.category,query.status,query.first,query.last,query.amount].filter(Boolean).length};
}
export function emptyEntryQuery() { return {text:"",category:"",status:"",first:"",last:"",amount:""}; }
