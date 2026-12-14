import { validate } from "./store.js";
import { updateScheduleAvailability } from "../modules/form-rules.js";
import { authorizeHandle } from "../modules/backup.js";
import {
  balance,
  used,
  availableToday,
  projectedBalance,
} from "../modules/finance.js";
import { isISODate, localISODate } from "./dates.js";
import { supportsPwaOrigin } from "./pwa.js";
import {
  monthlyDate,
  createInstallments,
  createRecurring,
  materializeRecurring,
  stopRecurring,
  pauseRecurring,
  resumeRecurring,
  cancelFutureInstallments,
  excludeRecurringOccurrence,
} from "../modules/schedules.js";
import { collectAlerts, operationalAlert } from "../modules/alerts.js";
import {
  addCategory,
  renameCategory,
  removeCategory,
  removeLimit,
  setLimit,
} from "../modules/categories.js";

// Cria um resultado uniforme para a tela e para o relatório exportado.
function result(module, id, status, detail) {
  return { module, id, status, detail, time: new Date().toISOString() };
}

// Executa uma verificação sem permitir que uma falha interrompa as demais.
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

// Cria um cenário descartável para testar edição sem tocar nos dados reais.
function categoryFixture(month) {
  return {
    version: 1,
    categories: ["Outros", "Mercado"],
    limits: { Mercado: 80 },
    items: [
      {
        id: "teste",
        title: "Cenário",
        category: "Mercado",
        type: "saida",
        status: "realizado",
        date: `${month}-01`,
        cents: 1000,
      },
    ],
  };
}

// Examina dados reais e cenários financeiros isolados, sem alterar as contas do usuário.
export function auditSync(data, backupStatus = "", options = {}) {
  const browserWindow = globalThis.window || {};
  const browserNavigator = globalThis.navigator || {};
  const items = Array.isArray(data?.items) ? data.items : [];
  const ids = items.map((item) => item.id);
  const today = localISODate();
  const month = today.slice(0, 7);
  const sample = {
    items: [
      {
        type: "entrada",
        status: "realizado",
        category: "Outros",
        date: `${month}-01`,
        cents: 20000,
      },
      {
        type: "saida",
        status: "realizado",
        category: "Mercado",
        date: `${month}-02`,
        cents: 5000,
      },
      {
        type: "investimento",
        status: "realizado",
        category: "Investimentos",
        date: `${month}-03`,
        cents: 3000,
      },
      {
        type: "saida",
        status: "previsto",
        category: "Mercado",
        date: `${month}-04`,
        cents: 10000,
      },
    ],
  };
  const checks = [
    check(
      "núcleo",
      "versão dos dados",
      () => data?.version === 1,
      "Formato conhecido",
      "Versão incompatível",
    ),
    check(
      "núcleo",
      "estrutura dos lançamentos",
      () => Array.isArray(data?.items),
      "Lista válida",
      "Lista ausente",
    ),
    check(
      "núcleo",
      "estrutura dos limites",
      () => !!data?.limits && typeof data.limits === "object",
      "Limites disponíveis",
      "Limites ausentes",
    ),
    check(
      "núcleo",
      "integridade do backup",
      () => !!validate(JSON.parse(JSON.stringify(data))),
      "Dados podem ser exportados",
      "Dados inválidos",
    ),
    check(
      "núcleo",
      "identificadores únicos",
      () => ids.length === new Set(ids).size,
      "Sem duplicatas",
      "Identificadores repetidos",
    ),
    check(
      "núcleo",
      "datas dos lançamentos",
      () => items.every((i) => isISODate(i.date)),
      "Datas reconhecidas",
      "Data inválida",
    ),
    check(
      "finanças",
      "saldo finito",
      () => Number.isFinite(balance(data)),
      "Cálculo disponível",
      "Cálculo inválido",
    ),
    check(
      "finanças",
      "saldo atual e previsão",
      () =>
        availableToday(sample, `${month}-03`) === 120 &&
        projectedBalance(sample, `${month}-04`) === 20,
      "Previsão soma os previstos sem alterar o saldo realizado",
      "Saldo atual ou previsto calculado incorretamente",
    ),
    check(
      "formulário",
      "aportes sem repetição ou parcelas",
      () => {
        const fieldset = { hidden: false, disabled: false };
        const recurring = { checked: true };
        const installments = { value: "3" };
        updateScheduleAvailability(
          "investimento",
          fieldset,
          recurring,
          installments,
        );
        return (
          fieldset.hidden &&
          fieldset.disabled &&
          !recurring.checked &&
          installments.value === "1"
        );
      },
      "Campos incompatíveis são ocultados, desabilitados e limpos",
      "O formulário pode enviar repetição ou parcelas junto de um aporte",
    ),
    check(
      "parcelas",
      "meses curtos e ano bissexto",
      () =>
        monthlyDate("2026-01-31", 1) === "2026-02-28" &&
        monthlyDate("2024-01-31", 1) === "2024-02-29",
      "Datas ajustadas para o último dia do mês",
      "Data de parcela inválida",
    ),
    check(
      "parcelas",
      "criação de parcelas sintética",
      () => {
        const rows = createInstallments(
          {
            id: "diagnostico",
            type: "saida",
            cents: 1000,
            date: "2026-01-31",
            status: "realizado",
          },
          3,
        );
        return (
          rows.length === 3 &&
          rows[1].date === "2026-02-28" &&
          rows[1].status === "previsto" &&
          rows.every((row) => row.installment.groupId === "diagnostico")
        );
      },
      "Parcelas mensais geradas no cenário temporário",
      "Parcelas não foram geradas corretamente",
    ),
    check(
      "recorrências",
      "geração sem duplicação",
      () => {
        const recurring = createRecurring({
          id: "serie-diagnostico",
          title: "Cenário",
          type: "entrada",
          cents: 1000,
          date: `${month}-05`,
          category: "Outros",
          notes: "",
        });
        const fixture = { recurring: [recurring], items: [] };
        const first = materializeRecurring(fixture, today, 2);
        const second = materializeRecurring(fixture, today, 2);
        const occurrence = fixture.items[0];
        excludeRecurringOccurrence(fixture, occurrence);
        fixture.items = fixture.items.filter((item) => item !== occurrence);
        const recreated = materializeRecurring(fixture, today, 2);
        const afterDelete = fixture.items.length;
        fixture.items.push(occurrence);
        if (fixture.items[0]) fixture.items[0].status = "realizado";
        stopRecurring(fixture, recurring.id, today);
        return (
          first > 0 &&
          second === 0 &&
          recreated === 0 &&
          afterDelete === first - 1 &&
          fixture.items[0]?.status === "realizado" &&
          fixture.recurring[0]?.endedAt === today
        );
      },
      "Recorrências não duplicadas e encerramento preservado",
      "Recorrência duplicada ou encerramento incompleto",
    ),
    check(
      "recorrências",
      "pausar e retomar série",
      () => {
        const series = createRecurring({
          id: "serie-pausa-diagnostico",
          title: "Cenário",
          type: "saida",
          cents: 1000,
          date: `${month}-10`,
          category: "Outros",
          notes: "",
        });
        const fixture = { recurring: [series], items: [] };
        // A série começa no dia 10; use a data do próprio cenário para
        // não confundir previsões antigas (preservadas) com futuras.
        const scenarioDate = series.anchor;
        materializeRecurring(fixture, scenarioDate, 1);
        const paused = pauseRecurring(fixture, series.id, scenarioDate);
        const stoppedCount = fixture.items.length;
        const resumed = resumeRecurring(fixture, series.id, scenarioDate);
        return paused && !series.paused && stoppedCount === 0 && resumed > 0;
      },
      "Pausa preserva a série; retomada recria previsões",
      "Pausa ou retomada não preservou o estado esperado",
    ),
    check(
      "parcelas",
      "cancelar parcelas futuras",
      () => {
        const fixture = {
          items: createInstallments(
            {
              id: "parcelas-diagnostico",
              type: "saida",
              cents: 1000,
              date: `${month}-01`,
              status: "realizado",
            },
            3,
          ),
        };
        fixture.items[1].status = "realizado";
        const removed = cancelFutureInstallments(
          fixture,
          "parcelas-diagnostico",
          today,
        );
        return removed === 1 && fixture.items.length === 2;
      },
      "Cancelamento mantém parcelas confirmadas",
      "Cancelamento removeu registros realizados ou manteve previsão futura",
    ),
    check(
      "alertas",
      "marcos e avisos sem repetição",
      () => {
        const fixture = {
          limits: { Mercado: 800 },
          alertPreferences: { limits: true, due: true, negative: true },
          alertMarkers: [],
          items: [
            {
              id: "gasto",
              type: "saida",
              status: "realizado",
              category: "Mercado",
              date: `${month}-01`,
              cents: 20000,
            },
            {
              id: "atrasada",
              type: "saida",
              status: "previsto",
              category: "Contas",
              date: "2020-01-01",
              cents: 1000,
            },
            {
              id: "futura",
              type: "saida",
              status: "previsto",
              category: "Contas",
              date: "2099-01-01",
              cents: 500000,
            },
          ],
        };
        const first = collectAlerts(fixture, today, { recordEvent: false });
        const second = collectAlerts(fixture, today, { recordEvent: false });
        return (
          first.some((alert) => alert.id.endsWith(":25")) &&
          first.some((alert) => ["due", "overdue"].includes(alert.type)) &&
          first.some((alert) => alert.type === "negative") &&
          second.length === 0
        );
      },
      "Limites, vencimentos e saldo negativo avisam uma vez",
      "Avisos ausentes ou repetidos após a primeira verificação",
    ),
    check(
      "alertas",
      "falhas de backup e armazenamento",
      () =>
        operationalAlert("backup")?.type === "backup" &&
        operationalAlert("storage")?.type === "backup" &&
        operationalAlert("indefinido") === null,
      "Mensagens para falhas de cópia e armazenamento disponíveis",
      "Tratamento de falha de armazenamento não disponível",
    ),
    check(
      "finanças",
      "entrada sintética",
      () => balance({ items: sample.items.slice(0, 1) }) === 200,
      "Receita soma ao saldo",
      "Receita não somou",
    ),
    check(
      "finanças",
      "despesa sintética",
      () => balance({ items: sample.items.slice(0, 2) }) === 150,
      "Despesa reduz saldo",
      "Despesa não reduziu",
    ),
    check(
      "investimentos",
      "aporte sintético",
      () => balance({ items: sample.items.slice(0, 3) }) === 120,
      "Aporte reduz saldo disponível",
      "Aporte não reduziu",
    ),
    check(
      "agenda",
      "previsto não altera saldo",
      () => balance(sample) === 120,
      "Agendamento preserva saldo",
      "Previsto alterou saldo",
    ),
    check(
      "agenda",
      "mês válido",
      () => /^\d{4}-\d{2}$/.test(month),
      "Mês local disponível",
      "Mês inválido",
    ),
    check(
      "limites",
      "mercado sintético",
      () => used(sample, "Mercado", month) === 50,
      "Só despesas confirmadas contam",
      "Limite somou valor indevido",
    ),
    check(
      "limites",
      "cartão sintético",
      () => used(sample, "Cartão de crédito", month) === 0,
      "Categorias separadas",
      "Categorias misturadas",
    ),
    check(
      "categorias",
      "criação sintética",
      () => {
        const fixture = categoryFixture(month);
        return (
          addCategory(fixture, "  Academia  ") === "Academia" &&
          fixture.categories.includes("Academia")
        );
      },
      "Nova categoria criada no cenário",
      "Criação de categoria falhou",
    ),
    check(
      "categorias",
      "renomeação e histórico",
      () => {
        const fixture = categoryFixture(month);
        renameCategory(fixture, "Mercado", "Compras");
        return (
          fixture.items[0].category === "Compras" &&
          fixture.limits.Compras === 80 &&
          !Object.hasOwn(fixture.limits, "Mercado")
        );
      },
      "Histórico e teto acompanham o nome",
      "Renomeação não preservou vínculos",
    ),
    check(
      "categorias",
      "exclusão protegida",
      () => {
        const fixture = categoryFixture(month);
        try {
          removeCategory(fixture, "Mercado");
          return false;
        } catch {
          return (
            fixture.categories.includes("Mercado") &&
            fixture.items[0].category === "Mercado"
          );
        }
      },
      "Categoria usada preservada",
      "Exclusão indevida no cenário",
    ),
    check(
      "limites",
      "novo teto sintético",
      () => {
        const fixture = categoryFixture(month);
        addCategory(fixture, "Academia");
        setLimit(fixture, "Academia", "125.50");
        return fixture.limits.Academia === 125.5;
      },
      "Teto personalizado gravado no cenário",
      "Teto personalizado falhou",
    ),
    check(
      "limites",
      "remoção de teto preserva categoria",
      () => {
        const fixture = categoryFixture(month);
        removeLimit(fixture, "Mercado");
        return (
          fixture.categories.includes("Mercado") &&
          !Object.hasOwn(fixture.limits, "Mercado")
        );
      },
      "Categoria permanece disponível e sai do orçamento",
      "Remoção do limite não foi persistida corretamente",
    ),
    check(
      "categorias",
      "nomes únicos",
      () =>
        !data.categories ||
        data.categories.map((name) => name.toLocaleLowerCase("pt-BR"))
          .length ===
          new Set(
            data.categories.map((name) => name.toLocaleLowerCase("pt-BR")),
          ).size,
      "Sem categorias repetidas",
      "Categorias duplicadas",
    ),
    check(
      "categorias",
      "vínculos dos lançamentos",
      () =>
        !data.categories ||
        items.every((item) => data.categories.includes(item.category)),
      "Lançamentos com categoria válida",
      "Lançamento com categoria ausente",
    ),
    check(
      "limites",
      "valores configurados",
      () =>
        Object.values(data.limits).every((n) => Number.isFinite(n) && n >= 0),
      "Limites numéricos",
      "Limite inválido",
    ),
    check(
      "armazenamento",
      "gravação local",
      () => {
        const key = "__contas_audit__";
        localStorage.setItem(key, "ok");
        const ok = localStorage.getItem(key) === "ok";
        localStorage.removeItem(key);
        return ok;
      },
      "Escrita e leitura concluídas",
      "Armazenamento indisponível",
    ),
    check(
      "logs",
      "histórico acessível",
      () => {
        const stored = JSON.parse(
          localStorage.getItem("contas-em-dia-logs-v2") || "[]",
        );
        return Array.isArray(stored);
      },
      "JSON de eventos legível",
      "JSON de eventos ilegível",
    ),
  ];
  checks.push(
    result(
      "ambiente",
      "conexão",
      browserNavigator.onLine ? "ok" : "info",
      browserNavigator.onLine
        ? "Conectado"
        : "Offline; os dados locais continuam acessíveis",
    ),
  );
  checks.push(
    result(
      "pwa",
      "service worker",
      "serviceWorker" in browserNavigator ? "ok" : "info",
      "serviceWorker" in browserNavigator
        ? "API disponível"
        : "Indisponível neste navegador",
    ),
  );
  const audioAvailable =
    typeof browserWindow.AudioContext === "function" ||
    typeof browserWindow.webkitAudioContext === "function";
  checks.push(
    result(
      "alertas",
      "som no navegador",
      audioAvailable ? "ok" : "info",
      audioAvailable
        ? "Som de aviso pode ser ativado em Ajustes"
        : "Som indisponível neste navegador",
    ),
  );
  const notificationsAvailable = "Notification" in browserWindow;
  checks.push(
    result(
      "alertas",
      "notificações do sistema",
      notificationsAvailable ? "ok" : "info",
      notificationsAvailable
        ? `API disponível; permissão ${browserWindow.Notification?.permission || "unknown"}`
        : "Este navegador não oferece notificações do sistema",
    ),
  );
  checks.push(
    result(
      "backup",
      "arquivo no disco",
      "showSaveFilePicker" in browserWindow ? "ok" : "info",
      "showSaveFilePicker" in browserWindow
        ? backupStatus || "Requer vínculo em Ajustes"
        : "Use exportação manual neste navegador",
    ),
  );
  checks.push(
    result(
      "armazenamento",
      "proteção de dados locais",
      options.loadIssue ? "fail" : "ok",
      options.loadIssue
        ? options.loadIssue.backupAvailable
          ? "Dados protegidos; cópia original disponível para recuperação"
          : "Dados protegidos; não foi possível guardar a cópia original"
        : "Nenhuma falha de leitura detectada",
    ),
  );
  return checks;
}

// Valida a estrutura de todas as telas sem inserir conteúdo ou alterar dados.
export function auditScreens(screens, parser = new DOMParser()) {
  const checks = [];
  for (const [name, renderScreen] of Object.entries(screens)) {
    try {
      const markup = renderScreen();
      const doc = parser.parseFromString(`<main>${markup}</main>`, "text/html");
      const ids = [...doc.querySelectorAll("[id]")].map((node) => node.id);
      checks.push(
        result(
          "telas",
          `${name}: conteúdo`,
          doc.querySelector("main")?.textContent.trim() ? "ok" : "fail",
          "Conteúdo renderizado",
        ),
      );
      checks.push(
        result(
          "telas",
          `${name}: IDs únicos`,
          ids.length === new Set(ids).size ? "ok" : "fail",
          ids.length === new Set(ids).size
            ? "Sem IDs repetidos"
            : "IDs repetidos na tela",
        ),
      );
      const required =
        {
          resumo: [".card.highlight", "#projection-date", "#new", ".limit-row"],
          lancamentos: ["#new", "#filter", "#records"],
          agenda: [".calendar-grid", "#prev", "#next", "#add-day"],
          limites: [
            "#limit-form",
            "#add-category-form",
            ".category-list",
            "#add-limit-row",
            ".save-all-limits",
          ],
          ajustes: [
            "#link-file",
            "#export",
            "#import",
            "#import-file",
            "#open-diagnostics",
            "#theme-picker",
            "#last-file-backup",
            "[data-alert-pref='limits']",
            "#test-alert-sound",
            "#enable-system-notifications",
          ],
          diagnostico: [
            "#verify",
            "#logs-report",
            ".diagnostic-simple",
            ".diagnostic-details",
          ],
          formulario: [
            "#entry-form",
            "[name='title']",
            "[name='amount']",
            "[name='date']",
            "#edit-categories",
          ],
        }[name] || [];
      const missing = required.filter(
        (selector) => !doc.querySelector(selector),
      );
      checks.push(
        result(
          name,
          "controles essenciais",
          missing.length ? "fail" : "ok",
          missing.length
            ? `${missing.length} controle(s) ausentes`
            : "Controles esperados presentes",
        ),
      );
      if (name === "formulario") {
        const recurringAvailable = !!doc.querySelector("#recurring-monthly");
        const installmentsAvailable = !!doc.querySelector(
          "[name='installments']",
        );
        checks.push(
          result(
            "recorrências",
            "controle no formulário",
            recurringAvailable ? "ok" : "info",
            recurringAvailable
              ? "Opção mensal disponível na tela"
              : "Regras sintéticas testadas; criação ainda não está disponível na tela",
          ),
          result(
            "parcelas",
            "controle no formulário",
            installmentsAvailable ? "ok" : "info",
            installmentsAvailable
              ? "Número de parcelas disponível na tela"
              : "Regras de calendário testadas; parcelamento ainda não está disponível na tela",
          ),
        );
      }
      if (name === "agenda") {
        const count = doc.querySelectorAll(".day[data-date]").length;
        checks.push(
          result(
            "agenda",
            "dias do calendário",
            count >= 28 && count <= 31 ? "ok" : "fail",
            `${count} dia(s) desenhado(s)`,
          ),
        );
      }
      const unnamed = [...doc.querySelectorAll("button")].some(
        (button) =>
          !button.textContent.trim() && !button.getAttribute("aria-label"),
      );
      checks.push(
        result(
          "acessibilidade",
          `${name}: botões nomeados`,
          unnamed ? "fail" : "ok",
          unnamed ? "Botão sem nome acessível" : "Botões com nome",
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "telas",
          `${name}: renderização`,
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  }
  return checks;
}

// Mede apenas a tela aberta no dispositivo atual; não simula outras resoluções.
export function auditLayout(root = document.querySelector("#app")) {
  if (!root)
    return [
      result(
        "layout",
        "raiz do aplicativo",
        "fail",
        "Elemento principal ausente",
      ),
    ];
  const viewport = document.documentElement.clientWidth;
  const overflow = document.documentElement.scrollWidth - viewport;
  const main = root.querySelector("main");
  const buttons = [...root.querySelectorAll("main button")].filter(
    (node) => node.getClientRects().length,
  );
  const tiny = buttons.filter((node) => {
    const rect = node.getBoundingClientRect();
    return rect.width < 24 || rect.height < 24;
  }).length;
  const range =
    viewport <= 520
      ? "celular compacto"
      : viewport <= 760
        ? "celular"
        : viewport <= 1199
          ? "tablet/desktop compacto"
          : viewport < 2000
            ? "desktop"
            : "monitor grande";
  const cards = root.querySelector(".month-cards");
  const grid =
    cards && typeof getComputedStyle === "function"
      ? getComputedStyle(cards).gridTemplateColumns.split(" ").filter(Boolean)
          .length
      : null;
  const expected = viewport <= 520 ? 1 : 3;
  const hasStyles = !!document.querySelector("style, link[rel='stylesheet']");
  return [
    result("layout", "faixa responsiva", "info", `${range} (${viewport}px)`),
    result(
      "layout",
      "CSS carregado",
      hasStyles ? "ok" : "fail",
      hasStyles ? "Estilos presentes" : "Estilos ausentes",
    ),
    result(
      "layout",
      "colunas do resumo mensal",
      grid === null ? "info" : grid === expected ? "ok" : "fail",
      grid === null
        ? "Tela atual sem cartões"
        : `${grid} coluna(s); esperado: ${expected}`,
    ),
    result(
      "layout",
      "largura da tela",
      viewport > 0 ? "ok" : "fail",
      `${viewport}px × ${globalThis.window?.innerHeight || 0}px`,
    ),
    result(
      "layout",
      "rolagem horizontal",
      overflow > 3 ? "fail" : "ok",
      overflow > 3
        ? `${overflow}px além da área visível`
        : "Sem transbordamento horizontal",
    ),
    result(
      "layout",
      "conteúdo principal",
      main?.getBoundingClientRect().width > 0 ? "ok" : "fail",
      main ? "Área principal presente" : "Área principal ausente",
    ),
    result(
      "layout",
      "controles pequenos",
      tiny ? "info" : "ok",
      tiny
        ? `${tiny} controle(s) com menos de 24px`
        : "Nenhum controle menor que 24px",
    ),
  ];
}

// Reúne verificações de telas, layout, cache, atualizações e armazenamento opcional.
export async function auditAsync(data, backupStatus, options = {}) {
  const browserWindow = globalThis.window || {};
  const browserNavigator = globalThis.navigator || {};
  const checks = auditSync(data, backupStatus, options);
  const backup = options.backupState || {};
  try {
    const granted = await authorizeHandle(
      { requestPermission: async () => "granted" },
      { recordState: false, recordEvent: false },
    );
    checks.push(
      result(
        "backup",
        "renovação de permissão",
        granted ? "ok" : "fail",
        granted
          ? "O fluxo de autorização respondeu corretamente"
          : "O fluxo de autorização não confirmou permissão",
      ),
    );
  } catch (error) {
    checks.push(
      result(
        "backup",
        "renovação de permissão",
        "fail",
        `${error.name || "Error"}; detalhes omitidos por privacidade`,
      ),
    );
  }
  checks.push(
    result(
      "backup",
      "estado da cópia em arquivo",
      backup.lastError
        ? "fail"
        : backup.permissionExpired
          ? "info"
          : backup.lastSuccessfulWriteAt
            ? "ok"
            : "info",
      backup.lastError
        ? "A última tentativa de gravação falhou"
        : backup.permissionExpired
          ? "A autorização do arquivo precisa ser renovada"
          : backup.lastSuccessfulWriteAt
            ? "Última cópia confirmada neste dispositivo"
            : "Nenhuma cópia em arquivo foi confirmada ainda",
    ),
  );
  if (options.screens && typeof DOMParser !== "undefined")
    checks.push(...auditScreens(options.screens));
  if (typeof document !== "undefined")
    checks.push(...auditLayout(options.root));
  if ("caches" in browserWindow && supportsPwaOrigin()) {
    try {
      const keys = await caches.keys();
      const own = keys.filter((key) => key.startsWith("contas-em-dia-"));
      checks.push(
        result(
          "pwa",
          "cache offline",
          own.length ? "ok" : "info",
          own.length
            ? `${own.length} cache(s) do aplicativo`
            : "Cache ainda não instalado",
        ),
      );
      const current = own.at(-1);
      if (current) {
        const cache = await caches.open(current);
        const appBase = new URL("./", globalThis.location.href);
        const cached = await Promise.all(
          [appBase.href, new URL("index.html", appBase).href].map((url) =>
            cache.match(url),
          ),
        );
        checks.push(
          result(
            "pwa",
            "página inicial em cache",
            cached.some(Boolean) ? "ok" : "fail",
            cached.some(Boolean)
              ? "Página disponível para abertura offline"
              : "Página inicial ausente no cache",
          ),
        );
      }
    } catch (error) {
      checks.push(
        result(
          "pwa",
          "cache offline",
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  } else {
    checks.push(
      result(
        "pwa",
        "cache offline",
        "info",
        "HTML local: cache de PWA não se aplica",
      ),
    );
  }
  if ("serviceWorker" in browserNavigator && supportsPwaOrigin()) {
    try {
      const registration =
        await browserNavigator.serviceWorker.getRegistration();
      checks.push(
        result(
          "atualizações",
          "registro do PWA",
          registration?.active ? "ok" : "info",
          registration?.active
            ? "Service worker ativo"
            : "Ainda não há versão ativa",
        ),
      );
      checks.push(
        result(
          "alertas",
          "notificação persistente",
          registration?.showNotification ? "ok" : "info",
          registration?.showNotification
            ? "O navegador oferece avisos persistentes"
            : "O navegador não oferece avisos persistentes neste contexto",
        ),
      );
      checks.push(
        result(
          "atualizações",
          "nova versão aguardando",
          "info",
          registration?.waiting
            ? "Atualização aguardando ativação"
            : "Nenhuma atualização pendente detectada",
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "atualizações",
          "registro do PWA",
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  } else {
    checks.push(
      result(
        "atualizações",
        "registro do PWA",
        "info",
        "Exige PWA hospedado em HTTPS ou localhost",
      ),
    );
  }
  if ("indexedDB" in browserWindow) {
    try {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("contas-em-dia-handles", 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore("settings");
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      });
      checks.push(
        result("backup", "IndexedDB", "ok", "Banco do vínculo acessível"),
      );
    } catch (error) {
      checks.push(
        result(
          "backup",
          "IndexedDB",
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  } else {
    checks.push(result("backup", "IndexedDB", "info", "Use backup manual"));
  }
  if (browserNavigator.storage?.estimate) {
    try {
      const estimate = await browserNavigator.storage.estimate();
      const ratio = estimate.quota
        ? Math.round((estimate.usage / estimate.quota) * 100)
        : 0;
      checks.push(
        result(
          "armazenamento",
          "uso do espaço",
          ratio >= 90 ? "info" : "ok",
          `${ratio}% da cota do navegador em uso`,
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "armazenamento",
          "uso do espaço",
          "info",
          "Estimativa indisponível",
        ),
      );
    }
  }
  return checks;
}
