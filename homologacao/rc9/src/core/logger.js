  var KEY2 = "contas-em-dia-logs-v2";
  var MAX = 500;
  var SAFE_DETAIL_KEYS = /* @__PURE__ */ new Set([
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
    "categories"
  ]);
  function safeErrorMessage(value2) {
    const message = String(value2 || "").toLocaleLowerCase("pt-BR");
    if (/quota|storage|space|armazen/.test(message))
      return "Armazenamento sem espa\xE7o dispon\xEDvel";
    if (/permission|denied|notallowed|permiss/.test(message))
      return "Permiss\xE3o negada ou expirada";
    if (/invalid|malformed|schema|inválid/.test(message))
      return "Dados ou formato inv\xE1lidos";
    if (/network|fetch|connection|rede|conex/.test(message))
      return "Falha de conex\xE3o";
    if (/syntax|unexpected token|sintaxe/.test(message)) return "Erro de sintaxe";
    if (/not found|404|não encontrado/.test(message))
      return "Recurso n\xE3o encontrado";
    if (/unsupported|not supported|indisponível/.test(message))
      return "Recurso indispon\xEDvel";
    return "Erro interno; detalhes livres foram ocultados por privacidade";
  }
  var safe = (v) => {
    if (v == null) return null;
    if (typeof v === "string") return v.slice(0, 250);
    if (typeof v === "number" || typeof v === "boolean") return v;
    return "[omitido]";
  };
  function log(module, action, level = "info", details = {}) {
    try {
      let records2 = JSON.parse(localStorage.getItem(KEY2) || "[]");
      if (!Array.isArray(records2)) records2 = [];
      let meta = {};
      for (let [key, value2] of Object.entries(details))
        if (SAFE_DETAIL_KEYS.has(key))
          meta[key] = key === "message" ? safeErrorMessage(value2) : safe(value2);
      records2.push({
        time: (/* @__PURE__ */ new Date()).toISOString(),
        module,
        action,
        level,
        details: meta
      });
      localStorage.setItem(KEY2, JSON.stringify(records2.slice(-MAX)));
    } catch (e) {
      console.warn("Log indispon\xEDvel; libere espa\xE7o no dispositivo");
    }
  }
  function records() {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY2) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (entry) => entry && typeof entry.time === "string" && typeof entry.module === "string" && typeof entry.action === "string" && typeof entry.level === "string"
      );
    } catch {
      return [];
    }
  }
  function diagnostics(data2, backupStatus = "", options = {}) {
    return auditSync(data2, backupStatus, options);
  }
  function exportLogs(data2, backupStatus = "", fullChecks2 = null, backupState2 = {}, loadIssue3 = null) {
    const checks = fullChecks2 || diagnostics(data2, backupStatus, { loadIssue: loadIssue3 });
    const events = records();
    return {
      app: "Contas em Dia",
      version: 4,
      reportSchemaVersion: 4,
      appVersion: APP_VERSION,
      appBuild: APP_BUILD,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      environment: {
        userAgent: navigator.userAgent,
        online: navigator.onLine,
        protocol: location.protocol,
        viewport: typeof window !== "undefined" ? {
          width: window.innerWidth ?? null,
          height: window.innerHeight ?? null,
          pixelRatio: window.devicePixelRatio ?? null
        } : null,
        language: navigator.language || null,
        standalone: typeof matchMedia === "function" ? matchMedia("(display-mode: standalone)").matches : false
      },
      modules: {
        core: "v2",
        finance: "v2",
        calendar: "v2",
        limits: "v2",
        backup: "v2",
        ui: "v2"
      },
      checks,
      summary: {
        checksTotal: checks.length,
        failures: checks.filter((item) => item.status === "fail").length,
        informational: checks.filter((item) => item.status === "info").length,
        itemCount: Array.isArray(data2?.items) ? data2.items.length : null,
        lastSavedAt: data2?.updatedAt || null,
        backup: {
          linked: backupState2.linked === true,
          permissionExpired: backupState2.permissionExpired === true,
          lastSuccessfulWriteAt: backupState2.lastSuccessfulWriteAt || null,
          lastWriteFailed: !!backupState2.lastError
        },
        needsDataRecovery: !!loadIssue3,
        originalCopyAvailable: loadIssue3?.backupAvailable === true
      },
      events,
      methodology: {
        syntheticScenarios: "Executados em mem\xF3ria, sem modificar lan\xE7amentos",
        layout: "Medi\xE7\xE3o da tela atualmente aberta",
        screens: "Estrutura HTML gerada para todas as telas",
        updates: "Estado do service worker neste navegador"
      },
      eventCounts: events.reduce((totals, entry) => {
        totals[entry.module] = (totals[entry.module] || 0) + 1;
        return totals;
      }, {})
    };
  }
  function captureErrors() {
    window.addEventListener(
      "error",
      (e) => log("core", "uncaught_error", "error", {
        message: e.message,
        errorName: e.error?.name || "Error"
      })
    );
    window.addEventListener(
      "unhandledrejection",
      (e) => log("core", "unhandled_rejection", "error", {
        message: String(e.reason?.message || e.reason)
      })
    );
  }

