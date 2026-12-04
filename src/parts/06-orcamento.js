// Usa UTC apenas para aritmética de datas civis, sem deslocar o dia do lançamento.
function budgetPeriods(date) {
  if (!isISODate(date)) throw Error("Data inválida no orçamento.");
  const day = new Date(date + "T12:00:00Z");
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const civil = (point) => {
    if (point.getUTCFullYear() < 100) return "0100-01-01";
    if (point.getUTCFullYear() > 9999) return "9999-12-31";
    return point.toISOString().slice(0, 10);
  };
  const months = [2, 1, 0].map((offset) =>
    civil(
      new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - offset, 1)),
    ).slice(0, 7),
  );
  return {
    first: civil(monday),
    last: civil(sunday),
    months: [...new Set(months)],
  };
}

// Reinicia apenas os avisos da categoria cujo teto semanal mudou.
function clearWeeklyMarkers(data, id) {
  if (!id) return;
  data.alertMarkers = (data.alertMarkers || []).filter(marker =>
    !marker.startsWith("weeklimit:") || marker.slice(21, marker.lastIndexOf(":")) !== id);
}
// A ausência ou zero desativa a semana. A chave estável mantém o limite na renomeação.
function weeklyLimit(data, name, raw) {
  const id = data.categoryIds?.[name];
  if (
    !Object.hasOwn(data.categoryIds || {}, name) ||
    !id ||
    !Object.hasOwn(data.limits, name)
  )
    throw Error("Inclua a categoria no orçamento.");
  const cents = raw === "" ? 0 : decimalCents(raw, true);
  data.weeklyLimitCentsById ??= {};
  const previous = Object.hasOwn(data.weeklyLimitCentsById, id) ? data.weeklyLimitCentsById[id] : 0;
  if (previous !== cents) clearWeeklyMarkers(data, id);
  if (cents) data.weeklyLimitCentsById[id] = cents;
  else delete data.weeklyLimitCentsById[id];
}

// Indexa realizado e previsto separadamente, em uma passagem pelo livro.
function budgetSnapshot(data, today) {
  const periods = budgetPeriods(today);
  const months = new Map(periods.months.map((month) => [month, new Map()]));
  const week = new Map();
  const add = (map, item) => {
    if (!map) return;
    const amounts = map.get(item.category) || { spent: 0, planned: 0 };
    amounts[item.status === "realizado" ? "spent" : "planned"] += item.cents;
    map.set(item.category, amounts);
  };
  scanLedger(data.items, (item) => {
    if (item.type !== "saida") return;
    add(months.get(item.date.slice(0, 7)), item);
    if (item.date >= periods.first && item.date <= periods.last)
      add(week, item);
  });
  const month = months.get(periods.months.at(-1));
  const rows = Object.keys(data.limits).map((name) => {
    const id = data.categoryIds?.[name];
    return {
      name,
      id,
      limit: limitInCents(data, name),
      spent: month.get(name)?.spent ?? 0,
      planned: month.get(name)?.planned ?? 0,
      weekly: Object.hasOwn(data.weeklyLimitCentsById || {}, id) ? data.weeklyLimitCentsById[id] : 0,
      weekSpent: week.get(name)?.spent ?? 0,
      weekPlanned: week.get(name)?.planned ?? 0,
    };
  });
  return { ...periods, rows, months };
}

// Usa comparações inteiras para os limiares e preserva os marcadores mensais legados.
function budgetThresholds(data, date) {
  if (!Object.keys(data.limits || {}).length) return [];
  // Os testes e backups antigos podem omitir o mapa de IDs.
  const model = budgetSnapshot(data, date);
  const month = date.slice(0, 7);
  return model.rows.flatMap((row) =>
    [
      {
        key: `limit:${month}:${row.name}`,
        label: row.name,
        limit: row.limit,
        spent: row.spent,
      },
      {
        key: `weeklimit:${model.first}:${row.id}`,
        label: row.name + " (semana)",
        limit: row.weekly,
        spent: row.weekSpent,
      },
    ]
      .filter((entry) => entry.limit > 0)
      .map((entry) => ({
        ...entry,
        reached: [25, 50, 75, 100].filter(
          (value) =>
            BigInt(entry.spent) * 100n >= BigInt(entry.limit) * BigInt(value),
        ),
      })),
  );
}


// Percentual inteiro exato, inclusive para teto de um centavo.
function budgetPercent(spent, limit) {
  return limit > 0 ? BigInt(spent) * 100n / BigInt(limit) : 0n;
}
