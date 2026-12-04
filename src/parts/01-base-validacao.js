(() => {
var APP_VERSION = "1.7.0-rc.41";
var APP_BUILD = "Homologação — revisão necessária";

var DEFAULT_CATEGORIES = [
  "Outros",
  "Mercado",
  "Cart\xE3o de cr\xE9dito",
  "Moradia",
  "Contas",
  "Transporte",
  "Sa\xFAde",
  "Lazer",
  "Sal\xE1rio",
  "Investimentos",
];
function normalizeCategories(data2) {
  const values = Array.isArray(data2.categories)
    ? data2.categories
    : DEFAULT_CATEGORIES;
  const referenced = [
    ...data2.items.map((item) => item.category),
    ...Object.keys(data2.limits),
    ...(data2.recurring ?? []).flatMap((series) => [
      series.category,
      ...(series.terms || []).map((t) => t.category),
    ]),
  ];
  data2.categories = [
    .../* @__PURE__ */ new Set([...values, ...referenced, "Outros"]),
  ];
  if (data2.categories.length > 500)
    throw Error("O backup excede o limite de 500 categorias");
  // IDs persistem nas renomeações; nomes permanecem no formato de backup v1.
  const previous = data2.categoryIds || {};
  const ids = new Set();
  data2.categoryIds = Object.fromEntries(
    data2.categories.map((name) => {
      const id = Object.hasOwn(previous, name) ? previous[name] : newId();
      if (
        typeof id !== "string" ||
        !id ||
        id.length > 120 ||
        ["__proto__", "constructor", "prototype"].includes(id) ||
        ids.has(id)
      )
        throw Error("Identificador de categoria inválido ou duplicado");
      ids.add(id);
      return [name, id];
    }),
  );
  for (const item of [
    ...data2.items,
    ...(data2.recurring || []),
    ...(data2.recurring || []).flatMap((s) => s.terms || []),
  ]) {
    if (
      item.categoryId !== undefined &&
      item.categoryId !== data2.categoryIds[item.category]
    )
      throw Error("Vínculo de categoria inconsistente");
    item.categoryId = data2.categoryIds[item.category];
  }
  return data2;
}
function categoryName(value2, categories, current = null) {
  const name = String(value2 ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name || name.length > 45)
    throw Error("Use um nome de 1 a 45 caracteres");
  if (["__proto__", "constructor", "prototype"].includes(name.toLowerCase()))
    throw Error("Esse nome n\xE3o pode ser usado como categoria");
  if (
    categories.some(
      (item) =>
        item !== current &&
        item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"),
    )
  )
    throw Error("Essa categoria j\xE1 existe");
  return name;
}
function addCategory(data2, value2) {
  const name = categoryName(value2, data2.categories);
  if (data2.categories.length >= 500)
    throw Error("Limite de 500 categorias atingido");
  data2.categories.push(name);
  if (data2.categoryIds)
    Object.defineProperty(data2.categoryIds, name, {
      value: newId(),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return name;
}
function renameCategory(data2, oldName, value2) {
  if (oldName === "Outros")
    throw Error("A categoria Outros \xE9 necess\xE1ria");
  if (!data2.categories.includes(oldName))
    throw Error("Categoria n\xE3o encontrada");
  const name = categoryName(value2, data2.categories, oldName);
  if (name === oldName) return name;
  data2.categories = data2.categories.map((item) =>
    item === oldName ? name : item,
  );
  if (data2.categoryIds && Object.hasOwn(data2.categoryIds, oldName)) {
    Object.defineProperty(data2.categoryIds, name, {
      value: data2.categoryIds[oldName],
      enumerable: true,
      writable: true,
      configurable: true,
    });
    delete data2.categoryIds[oldName];
  }
  data2.items.forEach((item) => {
    if (item.category === oldName) item.category = name;
  });
  for (const series of data2.recurring ?? []) {
    if (series.category === oldName) series.category = name;
    for (const t of series.terms || [])
      if (t.category === oldName) t.category = name;
  }
  if (Object.hasOwn(data2.limits, oldName)) {
    data2.limits[name] = data2.limits[oldName];
    delete data2.limits[oldName];
  }
  // Migra o marcador sem emitir novamente um alerta já reconhecido.
  data2.alertMarkers = (data2.alertMarkers || []).map((m) =>
    m.startsWith("limit:") && m.slice(14, m.lastIndexOf(":")) === oldName
      ? m.slice(0, 14) + name + m.slice(m.lastIndexOf(":"))
      : m,
  );
  return name;
}
function removeCategory(data2, name) {
  if (name === "Outros") throw Error("A categoria Outros \xE9 necess\xE1ria");
  if (!data2.categories.includes(name))
    throw Error("Categoria n\xE3o encontrada");
  if (data2.items.some((item) => item.category === name))
    throw Error(
      "Esta categoria tem lan\xE7amentos. Renomeie-a para manter o hist\xF3rico.",
    );
  if (
    (data2.recurring ?? []).some(
      (series) =>
        series.category === name ||
        (series.terms || []).some((t) => t.category === name),
    )
  )
    throw Error(
      "Esta categoria tem recorr\xEAncias. Renomeie-a para manter os v\xEDnculos.",
    );
  data2.categories = data2.categories.filter((item) => item !== name);
  delete data2.limits[name];
  data2.alertMarkers = (data2.alertMarkers || []).filter(
    (m) => !m.startsWith("limit:") || m.slice(14, m.lastIndexOf(":")) !== name,
  );
  if (data2.limitCentsById && data2.categoryIds?.[name])
    delete data2.limitCentsById[data2.categoryIds[name]];
  clearWeeklyMarkers(data2, data2.categoryIds?.[name]);
  if (data2.weeklyLimitCentsById)
    delete data2.weeklyLimitCentsById[data2.categoryIds?.[name]];
  if (data2.categoryIds) delete data2.categoryIds[name];
}
function limitInCents(data2, name) {
  const id = data2.categoryIds?.[name];
  if (id && data2.limitCentsById && Object.hasOwn(data2.limitCentsById, id))
    return data2.limitCentsById[id];
  return Math.round(Number(Object.hasOwn(data2.limits || {}, name) ? data2.limits[name] : 0) * 100);
}
// O navegador normaliza o campo numérico para ponto decimal. Conversão exata, sem expoente.
function decimalCents(raw, allowZero = false) {
  if (!["number", "string"].includes(typeof raw))
    throw Error("Informe um valor decimal válido");
  const text = String(raw).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text))
    throw Error("Informe um valor com até duas casas decimais, sem expoente");
  const [integer, fraction = ""] = text.split(".");
  const cents = Number(integer) * 100 + Number(fraction.padEnd(2, "0"));
  if (
    !Number.isSafeInteger(cents) ||
    cents > MAX_ITEM_CENTS ||
    cents < (allowZero ? 0 : 1)
  )
    throw Error("Informe um valor válido");
  return cents;
}
function setLimit(data2, name, raw) {
  if (!data2.categories.includes(name))
    throw Error("Selecione uma categoria v\xE1lida");
  const cents = decimalCents(raw, true);
  const rounded = cents / 100;
  if (data2.limits[name] !== rounded)
    data2.alertMarkers = (data2.alertMarkers || []).filter(
      (m) =>
        !m.startsWith(`limit:`) || m.slice(14, m.lastIndexOf(":")) !== name,
    );
  Object.defineProperty(data2.limits, name, {
    value: rounded,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  if (data2.limitCentsById && data2.categoryIds?.[name])
    data2.limitCentsById[data2.categoryIds[name]] = cents;
}
function removeLimit(data2, name) {
  if (!data2.categories.includes(name))
    throw Error("Categoria n\xE3o encontrada");
  data2.alertMarkers = (data2.alertMarkers || []).filter(
    (m) => !m.startsWith("limit:") || m.slice(14, m.lastIndexOf(":")) !== name,
  );
  if (data2.limitCentsById && data2.categoryIds?.[name])
    delete data2.limitCentsById[data2.categoryIds[name]];
  clearWeeklyMarkers(data2, data2.categoryIds?.[name]);
  if (data2.weeklyLimitCentsById)
    delete data2.weeklyLimitCentsById[data2.categoryIds?.[name]];
  return delete data2.limits[name];
}

function localISODate(date = /* @__PURE__ */ new Date()) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month3 = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month3}-${day}`;
}
// A interface de previsão aceita somente datas civis a partir de hoje.
function isProjectionDate(value, today) {
  return isISODate(value) && value >= today;
}

var KEY = "contas-em-dia-v1";
var QUARANTINE_KEY = `${KEY}-corrompido`;
var RESTORE_HISTORY_KEY = `${KEY}-pre-restore`;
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
      series.type === "investimento" ||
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
    // Exclusões identificam somente ocorrências mensais originais da própria série.
    const exclusions = new Set();
    for (const id of series.excluded) {
      const origin = id.slice(series.id.length + 1);
      if (!id.startsWith(series.id + ":") || !isISODate(origin) || origin < series.anchor || exclusions.has(id))
        throw Error("Exclusão de recorrência inválida ou duplicada.");
      const offset = (Number(origin.slice(0, 4)) - Number(series.anchor.slice(0, 4))) * 12 + Number(origin.slice(5, 7)) - Number(series.anchor.slice(5, 7));
      if (monthlyDate(series.anchor, offset) !== origin)
        throw Error("Data de exclusão de recorrência inválida.");
      exclusions.add(id);
    }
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
  // O ID da ocorrência identifica a data original, mesmo após edição da data exibida.
  // Rejeita colisões antes da gravação; não corrige ou elimina registros importados.
  const seriesById = new Map(value2.recurring.map(series => [series.id, series]));
  const occurrences = new Map();
  for (const item of value2.items) {
    const exact = seriesById.get(item.id);
    const suffix = item.id.slice(-10);
    const parent = item.id.at(-11) === ":" && isISODate(suffix)
      ? seriesById.get(item.id.slice(0, -11)) : undefined;
    if ((exact && item.recurringId !== exact.id) ||
        (parent && item.recurringId !== parent.id))
      throw Error("Colisão de identificador de ocorrência de recorrência.");
    if (item.recurringId === undefined) continue;
    const series = seriesById.get(item.recurringId);
    if (!series) throw Error("Lançamento com recorrência ausente");
    const origin = recurringOrigin(item, series);
    if (!isISODate(origin) || origin < series.anchor)
      throw Error("Origem da ocorrência de recorrência inválida.");
    const offset = (Number(origin.slice(0, 4)) - Number(series.anchor.slice(0, 4))) * 12
      + Number(origin.slice(5, 7)) - Number(series.anchor.slice(5, 7));
    if (monthlyDate(series.anchor, offset) !== origin)
      throw Error("Data original da ocorrência incompatível com a recorrência.");
    const dates = occurrences.get(series.id) || new Set();
    if (dates.has(origin)) throw Error("Ocorrência de recorrência duplicada.");
    dates.add(origin);
    occurrences.set(series.id, dates);
  }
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
  if (value2.uiPreferences.coverageMonths !== undefined &&
      ![3, 6, 9, 12].includes(value2.uiPreferences.coverageMonths))
    throw Error("Cobertura da reserva inválida no backup");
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
  let backupAvailable = typeof raw === "string";
  try {
    // Não substitui a primeira evidência de corrupção por falhas posteriores.
    const existing = localStorage.getItem(QUARANTINE_KEY);
    if (existing === null && typeof raw === "string")
      localStorage.setItem(QUARANTINE_KEY, raw);
    backupAvailable = backupAvailable || localStorage.getItem(QUARANTINE_KEY) !== null ||
      localStorage.getItem(RESTORE_HISTORY_KEY) !== null;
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
      if (localStorage.getItem(QUARANTINE_KEY) !== null || localStorage.getItem(RESTORE_HISTORY_KEY) !== null) {
        protectUnreadable(null, new Error("Cópia de recuperação sem base principal"));
        return initial();
      }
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
    // Se não há espaço para duplicar a base inválida, ofereça o original intacto.
    return localStorage.getItem(QUARANTINE_KEY) ?? (loadIssue
      ? localStorage.getItem(KEY) ?? localStorage.getItem(RESTORE_HISTORY_KEY)
      : null);
  } catch {
    return null;
  }
}
function recover(data2) {
  const normalized = validate(data2);
  const previous = localStorage.getItem(KEY);
  const historyKey = RESTORE_HISTORY_KEY;
  const priorHistory = localStorage.getItem(historyKey);
  const quarantine = localStorage.getItem(QUARANTINE_KEY);
  const checkpoint = previous ?? quarantine;
  if (previous !== null) {
    let old;
    try {
      old = validate(JSON.parse(previous));
    } catch {}
    if (old && old.revision !== normalized.revision)
      throw Error(
        "Os dados mudaram durante a restauração. Recarregue e confirme novamente.",
      );
  }
  if (checkpoint !== null) localStorage.setItem(historyKey, checkpoint);
  try {
    save(normalized, true);
  } catch (error) {
    // Se a escrita principal falhar, a base atual não foi substituída.
    // Restaura também o checkpoint anterior, quando o navegador permitir.
    if (checkpoint !== null) {
      try {
        if (priorHistory === null) localStorage.removeItem(historyKey);
        else localStorage.setItem(historyKey, priorHistory);
      } catch (rollbackError) {
        log("store", "restore_history_failed", "error", { errorName: rollbackError.name });
      }
    }
    throw error;
  }
  try {
    // Uma primeira cópia distinta não foi transferida ao histórico: preserve-a.
    if (quarantine === checkpoint) localStorage.removeItem(QUARANTINE_KEY);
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
      if (stored === null && (localStorage.getItem(QUARANTINE_KEY) !== null ||
          localStorage.getItem(RESTORE_HISTORY_KEY) !== null)) {
        protectUnreadable(null, new Error("Cópia de recuperação sem base principal"));
        throw Error("Restaure um backup antes de iniciar uma nova base.");
      }
      let previous = 0;
      if (stored !== null) {
        try {
          previous = validate(JSON.parse(stored)).revision;
        } catch (error) {
          protectUnreadable(stored, error);
          throw Error("Os dados locais ficaram inválidos. Baixe a cópia original ou restaure um backup antes de gravar.");
        }
      }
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

function updateScheduleAvailability(
  type,
  fieldset,
  recurring,
  installmentCount,
) {
  const unavailable = type === "investimento";
  if (fieldset) {
    fieldset.hidden = unavailable;
    fieldset.disabled = unavailable;
  }
  if (unavailable) {
    if (recurring) recurring.checked = false;
    if (installmentCount) installmentCount.value = "1";
  }
  return !unavailable;
}

var HANDLE = "backup-handle";
var BACKUP_STATE = "contas-em-dia-backup-state-v1";
function readBackupState() {
  try {
    return JSON.parse(localStorage.getItem(BACKUP_STATE) || "{}") || {};
  } catch {
    return {};
  }
}
function updateBackupState(changes) {
  try {
    localStorage.setItem(
      BACKUP_STATE,
      JSON.stringify({ ...readBackupState(), ...changes }),
    );
  } catch (error) {
    log("backup", "state_save_failed", "error", {
      errorName: error.name || "Error",
    });
  }
}
function db() {
  return new Promise((resolve, reject) => {
    let req = indexedDB.open("contas-em-dia-handles", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("settings");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      log("backup", "database_open_failed", "error", {
        errorName: req.error?.name || "Error",
      });
      reject(req.error);
    };
  });
}
// Só confirma o vínculo após o commit da transação que guarda o seletor.
async function handleSet(handle) {
  const connection = await db();
  try {
    await new Promise((resolve, reject) => {
      const transaction = connection.transaction("settings", "readwrite");
      transaction.oncomplete = resolve;
      transaction.onabort = () =>
        reject(
          transaction.error ||
            new DOMException("Vínculo cancelado", "AbortError"),
        );
      transaction.objectStore("settings").put(handle, HANDLE);
    });
    log("backup", "linked");
  } catch (error) {
    log("backup", "link_save_failed", "error", { errorName: error.name });
    throw error;
  } finally {
    connection.close();
  }
}
async function handleGet() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction("settings");
    let q = t.objectStore("settings").get(HANDLE);
    q.onsuccess = () => {
      const result2 = q.result;
      d.close();
      resolve(result2);
    };
    q.onerror = () => {
      d.close();
      log("backup", "handle_load_failed", "error", {
        errorName: q.error?.name || "Error",
      });
      reject(q.error);
    };
  });
}
async function authorizeHandle(
  handle,
  { recordState = true, recordEvent = true } = {},
) {
  if (!handle || typeof handle.requestPermission !== "function") return false;
  const permission = await handle.requestPermission({ mode: "readwrite" });
  const granted = permission === "granted";
  if (recordState)
    updateBackupState({
      linked: true,
      permissionExpired: !granted,
      ...(granted ? { lastError: null } : {}),
    });
  if (recordEvent)
    log(
      "backup",
      granted ? "permission_renewed" : "permission_not_renewed",
      granted ? "info" : "warning",
    );
  return granted;
}
function createWriter(onStatus) {
  let handle = null,
    queue = Promise.resolve();
  let generation = 0;
  return {
    set(h) {
      handle = h;
      generation++;
    },
    write(data2) {
      if (!handle) return Promise.resolve(false);
      const target = handle;
      const binding = generation;
      const snapshot = JSON.stringify(data2, null, 2);
      const perform = async () => {
        // Se o destino mudou, não abra nem confirme o arquivo anterior.
        if (binding !== generation) return false;
        let payload = snapshot;
        if (storageMode === "indexeddb") {
          const latest = await readFinancialCurrent();
          if (!latest) throw Error("Base financeira indisponível");
          payload = JSON.stringify(latest, null, 2);
        }
        if (
          (await target.queryPermission({ mode: "readwrite" })) !== "granted"
        ) {
          if (binding === generation) {
            updateBackupState({ linked: true, permissionExpired: true });
            onStatus("Permiss\xE3o do arquivo expirada");
          }
          log("backup", "permission_expired", "warning");
          return false;
        }
        if (binding !== generation) return false;
        const stream = await target.createWritable();
        try {
          if (binding === generation) await stream.write(payload);
          if (binding !== generation) {
            await stream.abort();
            log("backup", "obsolete_write_cancelled");
            return false;
          }
          await stream.close();
        } catch (error) {
          try {
            await stream.abort();
          } catch {}
          throw error;
        }
        const verified = typeof target.getFile === "function";
        if (!verified)
          throw Error("Não foi possível conferir o arquivo gravado");
        if (verified) {
          const saved = await (await target.getFile()).text();
          if (saved !== payload)
            throw Error(
              "A confer\xEAncia da c\xF3pia n\xE3o corresponde ao arquivo",
            );
        }
        if (binding === generation)
          updateBackupState({
            linked: true,
            permissionExpired: false,
            lastSuccessfulWriteAt: /* @__PURE__ */ new Date().toISOString(),
            lastSuccessfulRevision: JSON.parse(payload).revision ?? null,
            lastError: null,
          });
        if (binding === generation)
          onStatus(
            "Arquivo atualizado " +
              /* @__PURE__ */ new Date().toLocaleTimeString("pt-BR"),
          );
        log("backup", "automatic_write", "info", { verified });
        return true;
      };
      queue = queue
        .then(() => {
          if (storageMode === "indexeddb") {
            if (!globalThis.navigator?.locks?.request)
              throw Error(
                "Backup automático entre abas requer Web Locks. Use o backup manual.",
              );
            return navigator.locks.request(
              "ced-external-backup",
              { mode: "exclusive" },
              perform,
            );
          }
          return perform();
        })
        .catch((e) => {
          if (binding === generation)
            updateBackupState({
              linked: true,
              permissionExpired: false,
              lastError: e.name || "Error",
            });
          if (binding === generation) onStatus("Falha ao gravar: " + e.message);
          log("backup", "write_failed", "error", { errorName: e.name });
          return false;
        });
      return queue;
    },
  };
}

