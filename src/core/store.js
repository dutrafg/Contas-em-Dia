import { log } from "./logger.js";
import {
  DEFAULT_CATEGORIES,
  normalizeCategories,
} from "../modules/categories.js";
import { isISODate } from "./dates.js";

export const KEY = "contas-em-dia-v1";
const QUARANTINE_KEY = `${KEY}-corrompido`;
let loadIssue = null;

// Cria uma estrutura vazia para o primeiro uso do aplicativo.
export const initial = () => ({
  version: 1,
  items: [],
  categories: [...DEFAULT_CATEGORIES],
  recurring: [],
  alertPreferences: {
    limits: true,
    due: true,
    negative: true,
    sound: false,
    system: false,
  },
  alertMarkers: [],
  uiPreferences: { theme: "auto" },
  limits: { Mercado: 0, "Cartão de crédito": 0 },
  updatedAt: null,
});

const TYPES = new Set(["entrada", "saida", "investimento"]);
const STATUSES = new Set(["previsto", "realizado"]);
const isObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);

// Valida lançamentos, parcelas e séries antes de aceitar dados locais ou importados.
export function validate(value) {
  if (
    !isObject(value) ||
    value.version !== 1 ||
    !Array.isArray(value.items) ||
    !isObject(value.limits) ||
    value.items.length > 100000
  )
    throw Error("Backup inválido: confira o formato do arquivo");

  const ids = new Set();
  for (const item of value.items) {
    if (
      !isObject(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      item.id.length > 120 ||
      ids.has(item.id) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 100 ||
      typeof item.category !== "string" ||
      !item.category.trim() ||
      item.category.length > 45 ||
      (item.notes !== undefined &&
        (typeof item.notes !== "string" || item.notes.length > 500)) ||
      !TYPES.has(item.type) ||
      !isISODate(item.date) ||
      !Number.isSafeInteger(item.cents) ||
      item.cents <= 0 ||
      item.cents > 99_999_999_900 ||
      !STATUSES.has(item.status) ||
      (item.recurringId !== undefined &&
        (typeof item.recurringId !== "string" || item.recurringId.length > 120))
    )
      throw Error("Há um lançamento inválido ou repetido no backup");

    ids.add(item.id);
    if (item.installment !== undefined) {
      const part = item.installment;
      if (
        !isObject(part) ||
        !Number.isInteger(part.index) ||
        !Number.isInteger(part.total) ||
        part.total < 2 ||
        part.total > 60 ||
        part.index < 1 ||
        part.index > part.total ||
        typeof part.groupId !== "string" ||
        !part.groupId ||
        part.groupId.length > 120
      )
        throw Error("Há dados de parcelas inválidos no backup");
    }
  }

  for (const limit of Object.values(value.limits))
    if (
      typeof limit !== "number" ||
      !Number.isFinite(limit) ||
      limit < 0 ||
      limit > 999_999_999 ||
      Math.round(limit * 100) / 100 !== limit
    )
      throw Error("Há um limite inválido no backup");

  if (
    value.categories !== undefined &&
    (!Array.isArray(value.categories) ||
      value.categories.length > 500 ||
      value.categories.some(
        (name) => typeof name !== "string" || !name.trim() || name.length > 45,
      ))
  )
    throw Error("Há categorias inválidas no backup");

  if (value.recurring !== undefined && !Array.isArray(value.recurring))
    throw Error("A lista de recorrências é inválida no backup");
  value.recurring ??= [];
  const seriesIds = new Set();
  for (const series of value.recurring) {
    if (isObject(series)) {
      // Preenche campos recentes antes da validação para manter backups antigos.
      series.paused ??= false;
      series.endedAt ??= null;
      series.excluded ??= [];
    }
    if (
      !isObject(series) ||
      typeof series.id !== "string" ||
      !series.id ||
      series.id.length > 120 ||
      seriesIds.has(series.id) ||
      typeof series.title !== "string" ||
      !series.title.trim() ||
      series.title.length > 100 ||
      !TYPES.has(series.type) ||
      !Number.isSafeInteger(series.cents) ||
      series.cents <= 0 ||
      series.cents > 99_999_999_900 ||
      typeof series.category !== "string" ||
      !series.category.trim() ||
      series.category.length > 45 ||
      (series.notes !== undefined &&
        (typeof series.notes !== "string" || series.notes.length > 500)) ||
      !isISODate(series.anchor) ||
      typeof series.paused !== "boolean" ||
      (series.endedAt !== null &&
        series.endedAt !== undefined &&
        !isISODate(series.endedAt)) ||
      (series.excluded !== undefined &&
        (!Array.isArray(series.excluded) ||
          series.excluded.length > 5000 ||
          series.excluded.some(
            (id) => typeof id !== "string" || id.length > 140,
          )))
    )
      throw Error("Há uma recorrência inválida no backup");
    seriesIds.add(series.id);
  }

  value.alertPreferences = {
    limits: true,
    due: true,
    negative: true,
    sound: false,
    system: false,
    ...(isObject(value.alertPreferences) ? value.alertPreferences : {}),
  };
  if (
    Object.values(value.alertPreferences).some(
      (flag) => typeof flag !== "boolean",
    )
  )
    throw Error("As preferências de avisos são inválidas no backup");
  value.alertMarkers = Array.isArray(value.alertMarkers)
    ? value.alertMarkers
        .filter((marker) => typeof marker === "string" && marker.length <= 200)
        .slice(-5000)
    : [];
  value.uiPreferences = {
    theme: "auto",
    ...(isObject(value.uiPreferences) ? value.uiPreferences : {}),
  };
  if (!["auto", "light", "dark"].includes(value.uiPreferences.theme))
    value.uiPreferences.theme = "auto";

  return normalizeCategories(value);
}

// Preserva os dados ilegíveis em uma chave separada antes de bloquear gravações.
function protectUnreadable(raw, error) {
  let backupAvailable = false;
  try {
    if (typeof raw === "string") {
      if (!localStorage.getItem(QUARANTINE_KEY))
        localStorage.setItem(QUARANTINE_KEY, raw);
      backupAvailable = !!localStorage.getItem(QUARANTINE_KEY);
    }
  } catch {}
  loadIssue = {
    code: error?.name || "InvalidData",
    backupAvailable,
  };
  log("store", "read_failed", "error", { errorName: loadIssue.code });
}

// Lê os dados e arquiva a versão original quando não for possível validá-la.
export function read() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw === null) {
      loadIssue = null;
      return initial();
    }
    const data = validate(JSON.parse(raw));
    loadIssue = null;
    return data;
  } catch (error) {
    protectUnreadable(raw, error);
    return initial();
  }
}

// Informa à interface se os dados locais precisam ser recuperados.
export function getLoadIssue() {
  return loadIssue ? { ...loadIssue } : null;
}

// Devolve a cópia isolada dos dados inválidos para permitir download manual.
export function getQuarantinedData() {
  try {
    return localStorage.getItem(QUARANTINE_KEY);
  } catch {
    return null;
  }
}

// Grava uma restauração validada e só remove a quarentena após sucesso.
export function recover(data) {
  const normalized = validate(data);
  save(normalized, true);
  try {
    localStorage.removeItem(QUARANTINE_KEY);
  } catch {}
  loadIssue = null;
  return normalized;
}

// Salva o estado e restaura o valor anterior se a gravação falhar.
function save(data, allowRecovery) {
  if (loadIssue && !allowRecovery)
    throw Error("Importe um backup válido antes de fazer novas alterações");
  let old = null;
  const previousUpdatedAt = data.updatedAt;
  try {
    old = localStorage.getItem(KEY);
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(KEY, JSON.stringify(data));
    log("store", "saved", "info", { items: data.items.length });
    return true;
  } catch (error) {
    data.updatedAt = previousUpdatedAt;
    if (old !== null)
      try {
        localStorage.setItem(KEY, old);
      } catch {}
    log("store", "save_failed", "error", { errorName: error.name || "Error" });
    throw error;
  }
}

// Bloqueia qualquer sobrescrita dos dados ilegíveis até a importação confirmada.
export function persist(data) {
  return save(data, false);
}
