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
  if (!isISODate(record.date) || !Number.isSafeInteger(record.cents))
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
