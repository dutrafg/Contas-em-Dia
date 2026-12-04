function supportsPwaOrigin(origin = globalThis.location) {
  if (!origin || origin.origin === "null") return false;
  if (origin.protocol === "https:") return true;
  return (
    origin.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(origin.hostname)
  );
}

function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const random = Math.random().toString(36).slice(2);
  return `local-${Date.now().toString(36)}-${random}`;
}

function monthlyDate(anchor, offset) {
  if (!isISODate(anchor) || !Number.isInteger(offset) || offset < 0)
    throw Error("Informe uma data v\xE1lida e um intervalo mensal v\xE1lido");
  const [year, month3, day] = anchor.split("-").map(Number);
  const target = new Date(year, month3 - 1 + offset, 1);
  if (!Number.isFinite(target.getTime()) || target.getFullYear() > 9999)
    throw Error("Data fora do intervalo suportado");
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  return `${String(target.getFullYear()).padStart(4, "0")}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}
function createInstallments(record, count) {
  if (record.type !== "saida")
    throw Error("Parcelas est\xE3o dispon\xEDveis para despesas");
  if (!Number.isInteger(count) || count < 2 || count > 60)
    throw Error("Escolha de 2 a 60 parcelas");
  return Array.from({ length: count }, (_, index) => ({
    ...record,
    id: index ? newId() : record.id,
    date: monthlyDate(record.date, index),
    status: index ? "previsto" : record.status,
    installment: { index: index + 1, total: count, groupId: record.id },
  }));
}
function createRecurring(record) {
  if (!isISODate(record.date) || !Number.isSafeInteger(record.cents) || record.cents < 1 || record.cents > MAX_ITEM_CENTS || !["entrada", "saida"].includes(record.type))
    throw Error("Confira a data e o valor antes de criar a recorr\xEAncia");
  return {
    id: record.id,
    title: record.title,
    type: record.type,
    cents: record.cents,
    category: record.category,
    notes: record.notes,
    anchor: record.date,
    // Guarda somente exclusões manuais; a ocorrência inicial é reconhecida pelo lançamento salvo.
    excluded: [],
    paused: false,
    endedAt: null,
  };
}
function materializeRecurring(data2, today3, horizon = 12) {
  if (
    !isISODate(today3) ||
    !Number.isInteger(horizon) ||
    horizon < 0 ||
    horizon > 120
  )
    throw Error("Período de previsão inválido");
  if (!horizon) return 0;
  const monthsRemaining =
    (9999 - Number(today3.slice(0, 4))) * 12 + 13 - Number(today3.slice(5, 7));
  const endMonth = monthlyDate(
    today3.slice(0, 7) + "-01",
    Math.min(horizon, monthsRemaining) - 1,
  ).slice(0, 7);
  const existing = new Map(data2.items.map((i) => [i.id, i]));
  const added = [];
  for (const series of data2.recurring ?? []) {
    if (series.paused || series.endedAt || !isISODate(series.anchor)) continue;
    const excluded = new Set(series.excluded || []);
    const floor = series.resumeFrom || series.anchor;
    const serial = (d) =>
      Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
    const start = Math.max(0, serial(floor) - serial(series.anchor));
    const end = serial(endMonth) - serial(series.anchor);
    for (let offset = start; offset <= end; offset++) {
      const date = monthlyDate(series.anchor, offset);
      if (date < floor) continue;
      const id = `${series.id}:${date}`;
      if (excluded.has(id)) continue;
      // Um ID já usado só pode representar uma ocorrência da mesma série.
      const initialRecord = offset === 0 ? existing.get(series.id) : undefined;
      const generatedRecord = existing.get(id);
      if (
        (initialRecord && initialRecord.recurringId !== series.id) ||
        (generatedRecord && generatedRecord.recurringId !== series.id)
      )
        throw Error(
          "Colisão de identificadores de recorrência. Confira o backup antes de gerar previsões.",
        );
      if (initialRecord && generatedRecord)
        throw Error(
          "Colisão: duas ocorrências representam a primeira data da série.",
        );
      if (initialRecord || generatedRecord) continue;
      if (data2.items.length + added.length >= 100000)
        throw Error("Limite de lançamentos atingido ao gerar recorrências");
      const terms = recurringTerms(series, date);
      added.push({
        id,
        date,
        title: terms.title,
        type: terms.type,
        cents: terms.cents,
        category: terms.category,
        notes: terms.notes,
        status: "previsto",
        recurringId: series.id,
      });
      existing.set(id, added[added.length - 1]);
    }
  }
  for (const item of added) data2.items.push(item);
  return added.length;
}
function recurringOrigin(item, series) {
  return item.id === series.id
    ? series.anchor
    : item.id.startsWith(series.id + ":")
      ? item.id.slice(series.id.length + 1)
      : null;
}
function recurringTerms(series, date) {
  let terms = series;
  for (const rule of series.terms || []) if (rule.from <= date) terms = rule;
  return terms;
}
function isUnchangedForecast(item, series) {
  if (item.status !== "previsto") return false;
  const originalDate = recurringOrigin(item, series);
  if (!originalDate) return false;
  const terms = recurringTerms(series, originalDate);
  return (
    originalDate === item.date &&
    item.title === terms.title &&
    item.type === terms.type &&
    item.cents === terms.cents &&
    item.category === terms.category &&
    (item.notes || "") === (terms.notes || "")
  );
}
function editRecurringTerms(data2, item, nextRecord, scope) {
  const series = data2.recurring.find((s) => s.id === item.recurringId);
  if (!series || series.endedAt || !["future", "all"].includes(scope))
    throw Error("Série indisponível para edição");
  if (
    nextRecord.date !== item.date ||
    nextRecord.status !== item.status ||
    nextRecord.type === "investimento"
  )
    throw Error(
      "Para alterar data, situação ou converter em aporte, edite somente esta ocorrência.",
    );
  const from = scope === "all" ? series.anchor : recurringOrigin(item, series);
  if (!isISODate(from)) throw Error("Origem da ocorrência inválida");
  const changes = {
    title: nextRecord.title,
    type: nextRecord.type,
    cents: nextRecord.cents,
    category: nextRecord.category,
    notes: nextRecord.notes,
  };
  for (const entry of data2.items) {
    if (
      entry.recurringId !== series.id ||
      entry.status !== "previsto" ||
      recurringOrigin(entry, series) < from
    )
      continue;
    if (entry.id === item.id || isUnchangedForecast(entry, series)) {
      Object.assign(entry, changes);
      delete entry.categoryId;
    }
  }
  if (scope === "all") {
    Object.assign(series, changes);
    delete series.categoryId;
    series.terms = [];
  } else {
    series.terms = (series.terms || []).filter((r) => r.from < from);
    series.terms.push({ from, ...changes });
  }
  return true;
}
function excludeRecurringOccurrence(data2, item) {
  if (!item?.recurringId) return false;
  const series = (data2.recurring ?? []).find(
    (entry) => entry.id === item.recurringId,
  );
  if (!series) return false;
  const occurrenceId =
    item.id === series.id ? `${series.id}:${series.anchor}` : item.id;
  series.excluded ?? (series.excluded = []);
  if (!series.excluded.includes(occurrenceId))
    series.excluded.push(occurrenceId);
  return true;
}
function stopRecurring(data2, seriesId, today3) {
  const series = (data2.recurring ?? []).find((entry) => entry.id === seriesId);
  if (!series) return false;
  series.endedAt = today3;
  series.paused = false;
  data2.items = data2.items.filter(
    (item) =>
      item.recurringId !== seriesId ||
      item.date < today3 ||
      !isUnchangedForecast(item, series),
  );
  return true;
}
function pauseRecurring(data2, seriesId, today3) {
  const series = (data2.recurring ?? []).find((item) => item.id === seriesId);
  if (!series) return false;
  series.paused = true;
  data2.items = data2.items.filter(
    (item) =>
      item.recurringId !== seriesId ||
      item.date < today3 ||
      !isUnchangedForecast(item, series),
  );
  return true;
}
function resumeRecurring(data2, seriesId, today3) {
  const series = (data2.recurring ?? []).find((item) => item.id === seriesId);
  if (!series || series.endedAt) return 0;
  if (series.paused) series.resumeFrom = today3;
  series.paused = false;
  return materializeRecurring(data2, today3);
}
function cancelFutureInstallments(data2, groupId, today3) {
  const before = data2.items.length;
  data2.items = data2.items.filter(
    (item) =>
      item.installment?.groupId !== groupId ||
      item.status === "realizado" ||
      item.date < today3,
  );
  return before - data2.items.length;
}

var money = formatCents;
var dateLabelFormatter = new Intl.DateTimeFormat("pt-BR");
var dateLabel = (date) =>
  dateLabelFormatter.format(new Date(`${date}T12:00:00`));
function operationalAlert(kind) {
  if (kind === "backup")
    return {
      id: "backup-status",
      type: "backup",
      message:
        "A c\xF3pia em arquivo precisa de aten\xE7\xE3o. Confira Ajustes.",
    };
  if (kind === "storage")
    return {
      id: "storage-save-failed",
      type: "backup",
      message:
        "Os dados deste dispositivo n\xE3o foram salvos. Libere espa\xE7o e tente novamente.",
    };
  return null;
}
// Mantém a mesma mensagem para a lista de avisos e para os limiares persistidos.
function budgetAlert(entry, milestone) {
  return {
    id: `${entry.key}:${milestone}`,
    type: "limit",
    message: `${entry.label}: ${money(entry.spent)} de ${money(entry.limit)} gastos (${budgetPercent(entry.spent, entry.limit)}% do limite).`,
  };
}
function pendingAlerts(data2, today3) {
  const preferences = data2.alertPreferences || {};
  const alerts = [];
  if (preferences.limits !== false) {
    for (const entry of budgetThresholds(data2, today3)) {
      const highest = entry.reached.at(-1);
      if (highest) alerts.push(budgetAlert(entry, highest));
    }
  }
  if (preferences.due !== false) {
    const end = /* @__PURE__ */ new Date(`${today3}T12:00:00`);
    end.setDate(end.getDate() + 2);
    const endISO = end.getFullYear() > 9999 ? "9999-12-31" : localISODate(end);
    const due = (data2.items || [])
      .filter((item) => item.status === "previsto" && item.type === "saida")
      .filter(
        (item) =>
          item.date < today3 || (item.date >= today3 && item.date <= endISO),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const item of due) {
      const overdue = item.date < today3;
      alerts.push({
        id: `due:${overdue ? "overdue" : "soon"}:${item.id}:${item.date}`,
        type: overdue ? "overdue" : "due",
        message: overdue
          ? `${item.title || "Uma conta"} venceu em ${dateLabel(item.date)}. Confira se j\xE1 foi paga.`
          : `${item.title || "Uma conta"} vence em ${dateLabel(item.date)}.`,
      });
    }
  }
  if (preferences.negative !== false) {
    let running = 0;
    const future = new Map();
    for (const item of data2.items) {
      const delta = cashDelta(item);
      if (item.date <= today3) running += delta;
      else future.set(item.date, (future.get(item.date) || 0) + delta);
    }
    let date = running < 0 ? today3 : null;
    if (!date)
      for (const day of [...future.keys()].sort()) {
        running += future.get(day);
        if (running < 0) {
          date = day;
          break;
        }
      }
    if (date)
      alerts.push({
        id: `negative:${date}`,
        type: "negative",
        message: `O saldo previsto ficar\xE1 abaixo de zero em ${dateLabel(date)}.`,
      });
  }
  return alerts;
}
function collectAlerts(data2, today3, { recordEvent = false } = {}) {
  const preferences = data2.alertPreferences || {};
  const markers = new Set(data2.alertMarkers || []);
  const activeMarkers = new Set();
  const alerts = [];
  if (preferences.limits !== false) {
    for (const entry of budgetThresholds(data2, today3)) {
      for (const milestone of entry.reached) {
        const alert = budgetAlert(entry, milestone);
        activeMarkers.add(alert.id);
        if (!markers.has(alert.id)) {
          alerts.push(alert);
          markers.add(alert.id);
        }
      }
    }
  }
  if (preferences.due !== false) {
    const current = pendingAlerts(
      {
        ...data2,
        alertPreferences: { ...preferences, limits: false, negative: false },
      },
      today3,
    );
    for (const alert of current) {
      const marker = alert.id;
      activeMarkers.add(marker);
      if (!markers.has(marker)) {
        alerts.push(alert);
        markers.add(marker);
      }
    }
  }
  if (preferences.negative !== false) {
    const current = pendingAlerts(
      {
        ...data2,
        alertPreferences: { ...preferences, limits: false, due: false },
      },
      today3,
    ).find((alert) => alert.type === "negative");
    if (current) activeMarkers.add(current.id);
    if (current && !markers.has(current.id)) {
      alerts.push(current);
      markers.add(current.id);
    }
  }
  // Não descarta avisos ainda ativos; limita apenas marcadores históricos.
  data2.alertMarkers = [
    ...[...markers].filter((m) => !activeMarkers.has(m)).slice(-5000),
    ...activeMarkers,
  ];
  if (alerts.length && recordEvent)
    log("alertas", "alerts_created", "info", { count: alerts.length });
  return alerts;
}

function result(module, id, status, detail) {
  return {
    module,
    id,
    status,
    detail,
    time: /* @__PURE__ */ new Date().toISOString(),
  };
}
function check(module, id, test, success, failure) {
  try {
    const passed = test();
    return result(
      module,
      id,
      passed ? "ok" : "fail",
      passed ? success : failure,
    );
  } catch (error) {
    return result(
      module,
      id,
      "fail",
      `${error.name || "Error"}; detalhes omitidos por privacidade`,
    );
  }
}
function categoryFixture(month3) {
  return {
    version: 1,
    categories: ["Outros", "Mercado"],
    limits: { Mercado: 80 },
    items: [
      {
        id: "teste",
        title: "Cen\xE1rio",
        category: "Mercado",
        type: "saida",
        status: "realizado",
        date: `${month3}-01`,
        cents: 1e3,
      },
    ],
  };
}
