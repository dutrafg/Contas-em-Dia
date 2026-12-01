import { auditSync } from "./audit.js";
const KEY = "contas-em-dia-logs-v2",
  MAX = 500;
const SAFE_DETAIL_KEYS = new Set([
  "edit",
  "type",
  "status",
  "direction",
  "tab",
  "items",
  "count",
  "active",
  "checks",
  "failures",
  "durationMs",
  "verified",
  "width",
  "height",
  "errorName",
  "message",
  "categories",
]);
// Substitui mensagens de erro livres por códigos legíveis sem vazar conteúdo pessoal.
function safeErrorMessage(value) {
  const message = String(value || "").toLocaleLowerCase("pt-BR");
  if (/quota|storage|space|armazen/.test(message))
    return "Armazenamento sem espaço disponível";
  if (/permission|denied|notallowed|permiss/.test(message))
    return "Permissão negada ou expirada";
  if (/invalid|malformed|schema|inválid/.test(message))
    return "Dados ou formato inválidos";
  if (/network|fetch|connection|rede|conex/.test(message))
    return "Falha de conexão";
  if (/syntax|unexpected token|sintaxe/.test(message)) return "Erro de sintaxe";
  if (/not found|404|não encontrado/.test(message))
    return "Recurso não encontrado";
  if (/unsupported|not supported|indisponível/.test(message))
    return "Recurso indisponível";
  return "Erro interno; detalhes livres foram ocultados por privacidade";
}

// Limita valores e protege mensagens antes de gravar um evento.
const safe = (v) => {
  if (v == null) return null;
  if (typeof v === "string") return v.slice(0, 250);
  if (typeof v === "number" || typeof v === "boolean") return v;
  return "[omitido]";
};
// Registra um evento por módulo sem guardar valores nem descrições financeiras.
export function log(module, action, level = "info", details = {}) {
  try {
    let records = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(records)) records = [];
    let meta = {};
    for (let [key, value] of Object.entries(details))
      if (SAFE_DETAIL_KEYS.has(key))
        meta[key] = key === "message" ? safeErrorMessage(value) : safe(value);
    records.push({
      time: new Date().toISOString(),
      module,
      action,
      level,
      details: meta,
    });
    localStorage.setItem(KEY, JSON.stringify(records.slice(-MAX)));
  } catch (e) {
    console.warn("Log indisponível; libere espaço no dispositivo");
  }
}
// Lê os eventos recentes e devolve uma lista vazia se o armazenamento falhar.
export function records() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry) =>
        entry &&
        typeof entry.time === "string" &&
        typeof entry.module === "string" &&
        typeof entry.action === "string" &&
        typeof entry.level === "string",
    );
  } catch {
    return [];
  }
}
// Resume a auditoria síncrona para a prévia exibida ao abrir a tela.
export function diagnostics(data, backupStatus = "", options = {}) {
  return auditSync(data, backupStatus, options);
}
// Prepara um relatório JSON com ambiente, módulos, verificações e eventos.
export function exportLogs(
  data,
  backupStatus = "",
  fullChecks = null,
  backupState = {},
  loadIssue = null,
) {
  const checks = fullChecks || diagnostics(data, backupStatus, { loadIssue });
  const events = records();
  return {
    app: "Contas em Dia",
    version: 4,
    reportSchemaVersion: 4,
    appVersion: "1.6.8",
    generatedAt: new Date().toISOString(),
    environment: {
      userAgent: navigator.userAgent,
      online: navigator.onLine,
      protocol: location.protocol,
      viewport:
        typeof window !== "undefined"
          ? {
              width: window.innerWidth ?? null,
              height: window.innerHeight ?? null,
              pixelRatio: window.devicePixelRatio ?? null,
            }
          : null,
      language: navigator.language || null,
      standalone:
        typeof matchMedia === "function"
          ? matchMedia("(display-mode: standalone)").matches
          : false,
    },
    modules: {
      core: "v2",
      finance: "v2",
      calendar: "v2",
      limits: "v2",
      backup: "v2",
      ui: "v2",
    },
    checks,
    summary: {
      checksTotal: checks.length,
      failures: checks.filter((item) => item.status === "fail").length,
      informational: checks.filter((item) => item.status === "info").length,
      itemCount: Array.isArray(data?.items) ? data.items.length : null,
      lastSavedAt: data?.updatedAt || null,
      backup: {
        linked: backupState.linked === true,
        permissionExpired: backupState.permissionExpired === true,
        lastSuccessfulWriteAt: backupState.lastSuccessfulWriteAt || null,
        lastWriteFailed: !!backupState.lastError,
      },
      needsDataRecovery: !!loadIssue,
      originalCopyAvailable: loadIssue?.backupAvailable === true,
    },
    events,
    methodology: {
      syntheticScenarios: "Executados em memória, sem modificar lançamentos",
      layout: "Medição da tela atualmente aberta",
      screens: "Estrutura HTML gerada para todas as telas",
      updates: "Estado do service worker neste navegador",
    },
    eventCounts: events.reduce((totals, entry) => {
      totals[entry.module] = (totals[entry.module] || 0) + 1;
      return totals;
    }, {}),
  };
}
// Captura falhas inesperadas do JavaScript para o diagnóstico.
export function captureErrors() {
  window.addEventListener("error", (e) =>
    log("core", "uncaught_error", "error", {
      message: e.message,
      errorName: e.error?.name || "Error",
    }),
  );
  window.addEventListener("unhandledrejection", (e) =>
    log("core", "unhandled_rejection", "error", {
      message: String(e.reason?.message || e.reason),
    }),
  );
}
