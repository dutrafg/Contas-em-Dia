// Constrói um relatório de uma revisão persistida, sem alterar o livro financeiro.
function buildFinancialReport(data, options) {
  const {
    first,
    last,
    cutoff,
    category = "",
    type = "",
    status = "",
  } = options;
  if (
    ![first, last, cutoff].every(isISODate) ||
    first > last ||
    (type && !TYPES.has(type) && type !== "resgate") ||
    (status && !STATUSES.has(status)) ||
    (category && !data.categories?.includes(category))
  ) {
    throw Error("Confira as datas e os filtros do relatório.");
  }
  const rows = [];
  const daily = new Map();
  const filtered = { realizado: 0, previsto: 0 };
  const planned = { entrada: 0, saida: 0, investimento: 0, count: 0 };
  const totals = financialRange(
    data,
    cutoff,
    first,
    last,
    cutoff,
    (item, delta) => {
      if (item.status === "realizado")
        daily.set(item.date, (daily.get(item.date) ?? 0) + delta);
      else {
        planned[item.type] += item.cents;
        planned.count++;
      }
      if (
        (category && item.category !== category) ||
        (type && reportedType(item) !== type) ||
        (status && item.status !== status)
      )
        return;
      const {
        id,
        date,
        title,

        status: state,
        category: group,
        cents,
      } = item;
      rows.push({
        type: reportedType(item),
        id,
        date,
        title,

        status: state,
        category: group,
        cents,
        delta,
      });
      filtered[state] += delta;
    },
  );
  rows.sort((a, b) => a.date.localeCompare(b.date));
  let balance = totals.opening;
  const balances = [...daily.keys()].sort().map((date) => {
    balance += daily.get(date);
    return { date, balance };
  });
  return {
    revision: data.revision,
    first,
    last,
    cutoff,
    category,
    type,
    status,
    rows,
    balances,
    totals,
    planned,
    filtered,
  };
}

// Limites civis inclusivos dos atalhos mensal e anual.
function reportPreset(mode, today) {
  const [year, month] = today.split("-").map(Number);
  if (mode === "annual")
    return [today.slice(0, 4) + "-01-01", today.slice(0, 4) + "-12-31"];
  const prefix = today.slice(0, 7);
  return [
    prefix + "-01",
    prefix + "-" + new Date(Date.UTC(year, month, 0)).getUTCDate(),
  ];
}
