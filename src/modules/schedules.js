import { isISODate } from "../core/dates.js";
import { newId } from "../core/ids.js";

// Avança meses sem transformar 31 de janeiro em uma data de março.
export function monthlyDate(anchor, offset) {
  if (!isISODate(anchor) || !Number.isInteger(offset) || offset < 0)
    throw Error("Informe uma data válida e um intervalo mensal válido");
  const [year, month, day] = anchor.split("-").map(Number);
  const target = new Date(year, month - 1 + offset, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

// Expande parcelas em lançamentos previstos; a primeira segue a situação escolhida.
export function createInstallments(record, count) {
  if (record.type !== "saida")
    throw Error("Parcelas estão disponíveis para despesas");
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

// Cria o modelo da conta recorrente sem guardar informações fora dos dados locais.
export function createRecurring(record) {
  if (!isISODate(record.date) || !Number.isSafeInteger(record.cents))
    throw Error("Confira a data e o valor antes de criar a recorrência");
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

// Gera previsões futuras sem recriar ocorrências arquivadas, editadas ou encerradas.
export function materializeRecurring(data, today, horizon = 12) {
  if (!isISODate(today) || !Number.isInteger(horizon) || horizon < 0)
    throw Error("Informe uma data e um período de previsão válidos");
  if (horizon === 0) return 0;
  const monthStart = today.slice(0, 7) + "-01";
  const endMonth = monthlyDate(monthStart, horizon - 1);
  let created = 0;
  for (const series of data.recurring ?? []) {
    if (series.paused || series.endedAt || !isISODate(series.anchor)) continue;
    series.excluded ??= [];
    const existing = new Set(data.items.map((item) => item.id));
    for (let offset = 0; offset <= 240; offset++) {
      const date = monthlyDate(series.anchor, offset);
      if (date.slice(0, 7) > endMonth.slice(0, 7)) break;
      if (date.slice(0, 7) < monthStart.slice(0, 7)) continue;
      const id = `${series.id}:${date}`;
      const initialAlreadyExists =
        date === series.anchor &&
        data.items.some((item) => item.id === series.id && item.date === date);
      if (initialAlreadyExists) continue;
      if (series.excluded.includes(id) || existing.has(id)) continue;
      data.items.push({
        id,
        date,
        title: series.title,
        type: series.type,
        cents: series.cents,
        category: series.category,
        notes: series.notes,
        status: "previsto",
        recurringId: series.id,
      });
      existing.add(id);
      created++;
    }
  }
  return created;
}

// Identifica previsões geradas sem alterações, para preservar ajustes manuais.
function isUnchangedForecast(item, series) {
  if (item.id === series.id || item.status !== "previsto") return false;
  const prefix = `${series.id}:`;
  const originalDate = item.id.startsWith(prefix)
    ? item.id.slice(prefix.length)
    : null;
  return (
    originalDate === item.date &&
    item.title === series.title &&
    item.type === series.type &&
    item.cents === series.cents &&
    item.category === series.category &&
    (item.notes || "") === (series.notes || "")
  );
}

// Exclui apenas uma ocorrência da geração futura da série.
export function excludeRecurringOccurrence(data, item) {
  if (!item?.recurringId) return false;
  const series = (data.recurring ?? []).find(
    (entry) => entry.id === item.recurringId,
  );
  if (!series) return false;
  const occurrenceId =
    item.id === series.id ? `${series.id}:${item.date}` : item.id;
  series.excluded ??= [];
  if (!series.excluded.includes(occurrenceId))
    series.excluded.push(occurrenceId);
  return true;
}

// Encerra uma série e remove previsões padrão, preservando itens alterados ou realizados.
export function stopRecurring(data, seriesId, today) {
  const series = (data.recurring ?? []).find((entry) => entry.id === seriesId);
  if (!series) return false;
  series.endedAt = today;
  series.paused = false;
  data.items = data.items.filter(
    (item) =>
      item.recurringId !== seriesId ||
      item.date < today ||
      !isUnchangedForecast(item, series),
  );
  return true;
}

// Pausa uma série preservando seu cadastro e removendo somente previsões futuras.
export function pauseRecurring(data, seriesId, today) {
  const series = (data.recurring ?? []).find((item) => item.id === seriesId);
  if (!series) return false;
  series.paused = true;
  data.items = data.items.filter(
    (item) =>
      item.recurringId !== seriesId ||
      item.date < today ||
      !isUnchangedForecast(item, series),
  );
  return true;
}

// Retoma uma série pausada; a geração existente evita duplicar previsões.
export function resumeRecurring(data, seriesId, today) {
  const series = (data.recurring ?? []).find((item) => item.id === seriesId);
  if (!series || series.endedAt) return 0;
  series.paused = false;
  return materializeRecurring(data, today);
}

// Cancela apenas parcelas ainda previstas, mantendo as já pagas e as antigas.
export function cancelFutureInstallments(data, groupId, today) {
  const before = data.items.length;
  data.items = data.items.filter(
    (item) =>
      item.installment?.groupId !== groupId ||
      item.status === "realizado" ||
      item.date < today,
  );
  return before - data.items.length;
}
