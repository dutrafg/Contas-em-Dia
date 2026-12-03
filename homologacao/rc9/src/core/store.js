var MAX_ITEM_CENTS = 99_999_999_900;
var MAX_GROSS_CENTS = 1_000_000_000_000_000;
var KEY = "contas-em-dia-v1";
var QUARANTINE_KEY = `${KEY}-corrompido`;
var loadIssue = null;
var initial = () => ({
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
  limits: { Mercado: 0, "Cart\xE3o de cr\xE9dito": 0 },
  revision: 0,
  updatedAt: null,
});
var PALETTES = ["esmeralda", "midnight", "ocean", "minimal", "slate"];
var TYPES = /* @__PURE__ */ new Set(["entrada", "saida", "investimento"]);
var STATUSES = /* @__PURE__ */ new Set(["previsto", "realizado"]);
var isObject = (value2) =>
  !!value2 && typeof value2 === "object" && !Array.isArray(value2);
function validate(value2) {
  try {
    value2 = JSON.parse(JSON.stringify(value2));
  } catch {
    throw Error("Backup inv\xE1lido: confira o formato do arquivo");
  }
  if (
    !isObject(value2) ||
    value2.version !== 1 ||
    !Array.isArray(value2.items) ||
    !Array.isArray(value2.recurring ?? []) ||
    (value2.recurring ?? []).length > 1e5 ||
    !isObject(value2.limits) ||
    value2.items.length > 1e5
  )
    throw Error("Backup inv\xE1lido: confira o formato do arquivo");
  if (value2.categoryIds !== undefined && !isObject(value2.categoryIds))
    throw Error("Mapa de categorias inválido");
  const ids = new Set();
  const groups = new Map();
  let gross = 0;
  for (const item of value2.items) {
    if (
      !isObject(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      item.id.length > 131 ||
      ids.has(item.id) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 100 ||
      typeof item.category !== "string" ||
      !item.category.trim() ||
      item.category.length > 45 ||
      ["__proto__", "constructor", "prototype"].includes(
        item.category.toLowerCase(),
      ) ||
      (item.notes !== void 0 &&
        (typeof item.notes !== "string" || item.notes.length > 500)) ||
      !TYPES.has(item.type) ||
      !isISODate(item.date) ||
      !Number.isSafeInteger(item.cents) ||
      item.cents <= 0 ||
      item.cents > MAX_ITEM_CENTS ||
      !STATUSES.has(item.status) ||
      (item.recurringId !== void 0 &&
        (typeof item.recurringId !== "string" || item.recurringId.length > 120))
    )
      throw Error("H\xE1 um lan\xE7amento inv\xE1lido ou repetido no backup");
    ids.add(item.id);
    gross += item.cents;
    if (!Number.isSafeInteger(gross) || gross > MAX_GROSS_CENTS)
      throw Error("Total bruto acima do limite de precisão monetária");
    if (item.installment !== void 0) {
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
        throw Error("H\xE1 dados de parcelas inv\xE1lidos no backup");
      const group = groups.get(part.groupId) || {
        total: part.total,
        indices: new Set(),
      };
      if (
        item.type !== "saida" ||
        item.recurringId ||
        group.total !== part.total ||
        group.indices.has(part.index)
      )
        throw Error("Grupo de parcelas inconsistente");
      group.indices.add(part.index);
      groups.set(part.groupId, group);
    }
  }
  for (const [name, limit] of Object.entries(value2.limits)) {
    if (
      !name.trim() ||
      name.length > 45 ||
      ["__proto__", "constructor", "prototype"].includes(name.toLowerCase())
    )
      throw Error("H\xE1 uma categoria de limite inv\xE1lida no backup");
    if (
      typeof limit !== "number" ||
      !Number.isFinite(limit) ||
      limit < 0 ||
      limit > 999999999 ||
      Math.round(limit * 100) / 100 !== limit
    )
      throw Error("H\xE1 um limite inv\xE1lido no backup");
  }
  if (
    value2.categories !== void 0 &&
    (!Array.isArray(value2.categories) ||
      value2.categories.length > 500 ||
      value2.categories.some(
        (name) =>
          typeof name !== "string" ||
          !name.trim() ||
          name.length > 45 ||
          ["__proto__", "constructor", "prototype"].includes(
            name.toLowerCase(),
          ),
      ))
  )
    throw Error("H\xE1 categorias inv\xE1lidas no backup");
  if (value2.recurring !== void 0 && !Array.isArray(value2.recurring))
    throw Error("A lista de recorr\xEAncias \xE9 inv\xE1lida no backup");
  value2.recurring ?? (value2.recurring = []);
  const seriesIds = /* @__PURE__ */ new Set();
  for (const series of value2.recurring) {
    if (isObject(series)) {
      series.paused ?? (series.paused = false);
      series.endedAt ?? (series.endedAt = null);
      series.excluded ?? (series.excluded = []);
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
      series.cents > MAX_ITEM_CENTS ||
      typeof series.category !== "string" ||
      !series.category.trim() ||
      series.category.length > 45 ||
      ["__proto__", "constructor", "prototype"].includes(
        series.category.toLowerCase(),
      ) ||
      (series.notes !== void 0 &&
        (typeof series.notes !== "string" || series.notes.length > 500)) ||
      !isISODate(series.anchor) ||
      typeof series.paused !== "boolean" ||
      (series.endedAt !== null &&
        series.endedAt !== void 0 &&
        !isISODate(series.endedAt)) ||
      (series.excluded !== void 0 &&
        (!Array.isArray(series.excluded) ||
          series.excluded.length > 5e3 ||
          series.excluded.some(
            (id) => typeof id !== "string" || id.length > 140,
          )))
    )
      throw Error("H\xE1 uma recorr\xEAncia inv\xE1lida no backup");
    if (series.resumeFrom !== undefined && !isISODate(series.resumeFrom))
      throw Error("Data de retomada inválida");
    if (series.terms !== undefined) {
      if (!Array.isArray(series.terms) || series.terms.length > 500)
        throw Error("Regras de recorrência inválidas");
      let prev = "";
      for (const term of series.terms) {
        if (
          !isObject(term) ||
          !isISODate(term.from) ||
          term.from < series.anchor ||
          term.from <= prev ||
          typeof term.title !== "string" ||
          !term.title.trim() ||
          term.title.length > 100 ||
          !TYPES.has(term.type) ||
          term.type === "investimento" ||
          !Number.isSafeInteger(term.cents) ||
          term.cents <= 0 ||
          term.cents > MAX_ITEM_CENTS ||
          typeof term.category !== "string" ||
          !term.category.trim() ||
          term.category.length > 45 ||
          ["__proto__", "constructor", "prototype"].includes(
            term.category.toLowerCase(),
          ) ||
          (term.notes !== undefined &&
            (typeof term.notes !== "string" || term.notes.length > 500))
        )
          throw Error("Regra de recorrência inválida");
        prev = term.from;
      }
    }
    seriesIds.add(series.id);
  }
  for (const item of value2.items)
    if (item.recurringId !== undefined && !seriesIds.has(item.recurringId))
      throw Error("Lançamento com recorrência ausente");
  value2.revision ??= 0;
  if (!Number.isSafeInteger(value2.revision) || value2.revision < 0)
    throw Error("Revisão inválida");
  value2.alertPreferences = {
    limits: true,
    due: true,
    negative: true,
    sound: false,
    system: false,
    ...(isObject(value2.alertPreferences) ? value2.alertPreferences : {}),
  };
  if (
    Object.values(value2.alertPreferences).some(
      (flag) => typeof flag !== "boolean",
    )
  )
    throw Error("As prefer\xEAncias de avisos s\xE3o inv\xE1lidas no backup");
  value2.alertMarkers = Array.isArray(value2.alertMarkers)
    ? value2.alertMarkers
        .filter((marker) => typeof marker === "string" && marker.length <= 200)
        .slice(-110000)
    : [];
  value2.uiPreferences = {
    theme: "auto",
    ...(isObject(value2.uiPreferences) ? value2.uiPreferences : {}),
  };
  if (!["auto", "light", "dark"].includes(value2.uiPreferences.theme))
    value2.uiPreferences.theme = "auto";
  if (!PALETTES.includes(value2.uiPreferences.palette))
    delete value2.uiPreferences.palette;
  normalizeCategories(value2);
  const cents = Object.fromEntries(
    Object.entries(value2.limits).map(([name, amount]) => [
      value2.categoryIds[name],
      Math.round(amount * 100),
    ]),
  );
  if (value2.limitCentsById !== undefined) {
    if (
      !isObject(value2.limitCentsById) ||
      Object.keys(value2.limitCentsById).length !== Object.keys(cents).length ||
      Object.entries(cents).some(
        ([id, v]) =>
          !Object.hasOwn(value2.limitCentsById, id) ||
          value2.limitCentsById[id] !== v,
      )
    )
      throw Error("Limites em centavos inconsistentes com o backup");
  }
  value2.limitCentsById = cents;
  // Backups anteriores não tinham limite semanal. Não crie limites por padrão.
  const weekly =
    value2.weeklyLimitCentsById === undefined
      ? {}
      : value2.weeklyLimitCentsById;
  if (
    !isObject(weekly) ||
    Object.entries(weekly).some(
      ([id, amount]) =>
        !Object.hasOwn(cents, id) ||
        !Number.isSafeInteger(amount) ||
        amount < 1 ||
        amount > MAX_ITEM_CENTS,
    )
  )
    throw Error("Limite semanal inválido ou sem categoria ativa");
  value2.weeklyLimitCentsById = weekly;
  validatePortfolio(value2);
  return value2;
}
function protectUnreadable(raw, error) {
  let backupAvailable = false;
  try {
    if (typeof raw === "string") {
      localStorage.setItem(QUARANTINE_KEY, raw);
      backupAvailable = localStorage.getItem(QUARANTINE_KEY) === raw;
    }
  } catch {}
  loadIssue = {
    code: error?.name || "InvalidData",
    backupAvailable,
  };
  log("store", "read_failed", "error", { errorName: loadIssue.code });
}
function read() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw === null) {
      loadIssue = null;
      return initial();
    }
    const data2 = validate(JSON.parse(raw));
    loadIssue = null;
    return data2;
  } catch (error) {
    protectUnreadable(raw, error);
    return initial();
  }
}
function getLoadIssue() {
  return loadIssue ? { ...loadIssue } : null;
}
function getQuarantinedData() {
  try {
    return localStorage.getItem(QUARANTINE_KEY);
  } catch {
    return null;
  }
}
function recover(data2) {
  const normalized = validate(data2);
  const previous = localStorage.getItem(KEY);
  if (previous !== null) {
    let old;
    try {
      old = validate(JSON.parse(previous));
    } catch {}
    if (old && old.revision !== normalized.revision)
      throw Error(
        "Os dados mudaram durante a restauração. Recarregue e confirme novamente.",
      );
    localStorage.setItem(KEY + "-pre-restore", previous);
  }
  save(normalized, true);
  try {
    localStorage.removeItem(QUARANTINE_KEY);
  } catch {}
  loadIssue = null;
  return normalized;
}
function save(data2, allowRecovery) {
  if (loadIssue && !allowRecovery)
    throw Error(
      "Importe um backup v\xE1lido antes de fazer novas altera\xE7\xF5es",
    );
  const previousUpdatedAt = data2.updatedAt;
  try {
    const normalized = validate(data2);
    const stored = localStorage.getItem(KEY);
    if (!allowRecovery) {
      const previous = stored === null ? 0 : (JSON.parse(stored).revision ?? 0);
      if (previous !== normalized.revision)
        throw Error(
          "Conflito: os dados foram alterados em outra aba. Recarregue antes de salvar.",
        );
      if (!Number.isSafeInteger(previous + 1))
        throw Error("Revisão fora do intervalo seguro");
      normalized.revision = previous + 1;
    } else {
      normalized.revision = Math.max(Date.now(), normalized.revision + 1);
      if (!Number.isSafeInteger(normalized.revision))
        throw Error("Revisão fora do intervalo seguro");
    }
    normalized.updatedAt = new Date().toISOString();
    localStorage.setItem(KEY, JSON.stringify(normalized));
    for (const key of Object.keys(data2)) delete data2[key];
    for (const [key, value2] of Object.entries(normalized))
      Object.defineProperty(data2, key, {
        value: value2,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    log("store", "saved", "info", { items: normalized.items.length });
    return true;
  } catch (error) {
    data2.updatedAt = previousUpdatedAt;
    log("store", "save_failed", "error", { errorName: error.name || "Error" });
    throw error;
  }
}
function persist(data2) {
  return save(data2, false);
}

// Traduz falhas de armazenamento e evita mostrar detalhes internos do navegador.
function financialSaveMessage(error) {
  switch (error?.name) {
    case "QuotaExceededError":
      return "Sem espaço disponível para salvar. As alterações não foram gravadas.";
    case "AbortError":
      return "A gravação foi interrompida. Tente novamente.";
    case "InvalidStateError":
    case "UnknownError":
      return "O armazenamento financeiro está indisponível. Baixe um backup em Ajustes antes de recarregar.";
    default:
      return error?.message || "Não foi possível salvar os dados.";
  }
}
