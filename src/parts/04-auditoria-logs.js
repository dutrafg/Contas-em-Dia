function auditSync(data2, backupStatus = "", options = {}) {
  const browserWindow = globalThis.window || {};
  const browserNavigator = globalThis.navigator || {};
  const items = Array.isArray(data2?.items) ? data2.items : [];
  const ids = items.map((item) => item.id);
  const today3 = localISODate();
  const month3 = today3.slice(0, 7);
  const sample = {
    items: [
      {
        type: "entrada",
        status: "realizado",
        category: "Outros",
        date: `${month3}-01`,
        cents: 2e4,
      },
      {
        type: "saida",
        status: "realizado",
        category: "Mercado",
        date: `${month3}-02`,
        cents: 5e3,
      },
      {
        type: "investimento",
        status: "realizado",
        category: "Investimentos",
        date: `${month3}-03`,
        cents: 3e3,
      },
      {
        type: "saida",
        status: "previsto",
        category: "Mercado",
        date: `${month3}-04`,
        cents: 1e4,
      },
    ],
  };
  const checks = [
    check(
      "regressão",
      "data inicial editada não duplica",
      () => {
        const record = {
          id: "reg-1",
          title: "Teste",
          type: "saida",
          cents: 100,
          date: "2026-12-10",
          category: "Outros",
          status: "previsto",
        };
        const d = {
          items: [{ ...record, date: "2026-12-12", recurringId: record.id }],
          recurring: [createRecurring(record)],
        };
        materializeRecurring(d, "2026-12-01", 2);
        return d.items.filter((i) => i.date.startsWith("2026-12")).length === 1;
      },
      "Ocorrência inicial mantida",
      "Ocorrência duplicada",
    ),
    check(
      "regressão",
      "encerrar antes da primeira data",
      () => {
        const r = {
          id: "reg-2",
          title: "Teste",
          type: "saida",
          cents: 100,
          date: "2026-12-10",
          category: "Outros",
          status: "previsto",
        };
        const d = {
          items: [{ ...r, recurringId: r.id }],
          recurring: [createRecurring(r)],
        };
        stopRecurring(d, r.id, "2026-12-01");
        return d.items.length === 0;
      },
      "Previsão removida",
      "Previsão indevida",
    ),
    check(
      "regressão",
      "seis vencimentos",
      () => {
        const d = initial();
        d.items = Array.from({ length: 6 }, (_, i) => ({
          id: "reg-" + i,
          title: "Teste",
          type: "saida",
          cents: 100,
          date: "2026-12-01",
          category: "Outros",
          status: "previsto",
        }));
        return (
          collectAlerts(d, "2026-12-02", { recordEvent: false }).filter(
            (a) => a.type === "overdue",
          ).length === 6
        );
      },
      "Todos processados",
      "Vencimentos ignorados",
    ),
    check(
      "regressão",
      "limite vazio rejeitado",
      () => {
        try {
          setLimit(initial(), "Mercado", "");
          return false;
        } catch {
          return true;
        }
      },
      "Entrada inválida rejeitada",
      "Valor vazio aceito",
    ),
    check(
      "regressão",
      "recorrência órfã rejeitada",
      () => {
        const d = initial();
        d.items = [
          {
            id: "reg",
            title: "Teste",
            type: "saida",
            cents: 100,
            date: "2026-12-01",
            category: "Outros",
            status: "previsto",
            recurringId: "inexistente",
          },
        ];
        try {
          validate(d);
          return false;
        } catch {
          return true;
        }
      },
      "Referência inválida rejeitada",
      "Referência inválida aceita",
    ),

    check(
      "n\xFAcleo",
      "vers\xE3o dos dados",
      () => data2?.version === 1,
      "Formato conhecido",
      "Vers\xE3o incompat\xEDvel",
    ),
    check(
      "n\xFAcleo",
      "estrutura dos lan\xE7amentos",
      () => Array.isArray(data2?.items),
      "Lista v\xE1lida",
      "Lista ausente",
    ),
    check(
      "n\xFAcleo",
      "estrutura dos limites",
      () => !!data2?.limits && typeof data2.limits === "object",
      "Limites dispon\xEDveis",
      "Limites ausentes",
    ),
    check(
      "n\xFAcleo",
      "integridade do backup",
      () => !!validate(JSON.parse(JSON.stringify(data2))),
      "Dados podem ser exportados",
      "Dados inv\xE1lidos",
    ),
    check(
      "n\xFAcleo",
      "identificadores \xFAnicos",
      () => ids.length === new Set(ids).size,
      "Sem duplicatas",
      "Identificadores repetidos",
    ),
    check(
      "n\xFAcleo",
      "datas dos lan\xE7amentos",
      () => items.every((i) => isISODate(i.date)),
      "Datas reconhecidas",
      "Data inv\xE1lida",
    ),
    check(
      "finan\xE7as",
      "saldo finito",
      () => Number.isFinite(balance(data2)),
      "C\xE1lculo dispon\xEDvel",
      "C\xE1lculo inv\xE1lido",
    ),
    check(
      "finan\xE7as",
      "saldo atual e previs\xE3o",
      () =>
        availableToday(sample, `${month3}-03`) === 120 &&
        projectedBalance(sample, `${month3}-04`) === 20,
      "Previs\xE3o soma os previstos sem alterar o saldo realizado",
      "Saldo atual ou previsto calculado incorretamente",
    ),
    check(
      "formul\xE1rio",
      "aportes sem repeti\xE7\xE3o ou parcelas",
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
      "Campos incompat\xEDveis s\xE3o ocultados, desabilitados e limpos",
      "O formul\xE1rio pode enviar repeti\xE7\xE3o ou parcelas junto de um aporte",
    ),
    check(
      "parcelas",
      "meses curtos e ano bissexto",
      () =>
        monthlyDate("2026-01-31", 1) === "2026-02-28" &&
        monthlyDate("2024-01-31", 1) === "2024-02-29",
      "Datas ajustadas para o \xFAltimo dia do m\xEAs",
      "Data de parcela inv\xE1lida",
    ),
    check(
      "parcelas",
      "cria\xE7\xE3o de parcelas sint\xE9tica",
      () => {
        const rows = createInstallments(
          {
            id: "diagnostico",
            type: "saida",
            cents: 1e3,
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
      "Parcelas mensais geradas no cen\xE1rio tempor\xE1rio",
      "Parcelas n\xE3o foram geradas corretamente",
    ),
    check(
      "recorr\xEAncias",
      "gera\xE7\xE3o sem duplica\xE7\xE3o",
      () => {
        const recurring = createRecurring({
          id: "serie-diagnostico",
          title: "Cen\xE1rio",
          type: "entrada",
          cents: 1e3,
          date: `${month3}-05`,
          category: "Outros",
          notes: "",
        });
        const fixture = { recurring: [recurring], items: [] };
        const first = materializeRecurring(fixture, today3, 2);
        const second = materializeRecurring(fixture, today3, 2);
        const occurrence = fixture.items[0];
        excludeRecurringOccurrence(fixture, occurrence);
        fixture.items = fixture.items.filter((item) => item !== occurrence);
        const recreated = materializeRecurring(fixture, today3, 2);
        const afterDelete = fixture.items.length;
        fixture.items.push(occurrence);
        if (fixture.items[0]) fixture.items[0].status = "realizado";
        stopRecurring(fixture, recurring.id, today3);
        return (
          first > 0 &&
          second === 0 &&
          recreated === 0 &&
          afterDelete === first - 1 &&
          fixture.items[0]?.status === "realizado" &&
          fixture.recurring[0]?.endedAt === today3
        );
      },
      "Recorr\xEAncias n\xE3o duplicadas e encerramento preservado",
      "Recorr\xEAncia duplicada ou encerramento incompleto",
    ),
    check(
      "recorr\xEAncias",
      "pausar e retomar s\xE9rie",
      () => {
        const series = createRecurring({
          id: "serie-pausa-diagnostico",
          title: "Cen\xE1rio",
          type: "saida",
          cents: 1e3,
          date: `${month3}-10`,
          category: "Outros",
          notes: "",
        });
        const fixture = { recurring: [series], items: [] };
        materializeRecurring(fixture, today3, 1);
        const paused = pauseRecurring(fixture, series.id, today3);
        const stoppedCount = fixture.items.length;
        const resumed = resumeRecurring(fixture, series.id, today3);
        return paused && !series.paused && stoppedCount === 0 && resumed > 0;
      },
      "Pausa preserva a s\xE9rie; retomada recria previs\xF5es",
      "Pausa ou retomada n\xE3o preservou o estado esperado",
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
              cents: 1e3,
              date: `${month3}-01`,
              status: "realizado",
            },
            3,
          ),
        };
        fixture.items[1].status = "realizado";
        const removed = cancelFutureInstallments(
          fixture,
          "parcelas-diagnostico",
          today3,
        );
        return removed === 1 && fixture.items.length === 2;
      },
      "Cancelamento mant\xE9m parcelas confirmadas",
      "Cancelamento removeu registros realizados ou manteve previs\xE3o futura",
    ),
    check(
      "alertas",
      "marcos e avisos sem repeti\xE7\xE3o",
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
              date: `${month3}-01`,
              cents: 2e4,
            },
            {
              id: "atrasada",
              type: "saida",
              status: "previsto",
              category: "Contas",
              date: "2020-01-01",
              cents: 1e3,
            },
            {
              id: "futura",
              type: "saida",
              status: "previsto",
              category: "Contas",
              date: "2099-01-01",
              cents: 5e5,
            },
          ],
        };
        const first = collectAlerts(fixture, today3, { recordEvent: false });
        const second = collectAlerts(fixture, today3, { recordEvent: false });
        return (
          first.some((alert) => alert.id.endsWith(":25")) &&
          first.some((alert) => ["due", "overdue"].includes(alert.type)) &&
          first.some((alert) => alert.type === "negative") &&
          second.length === 0
        );
      },
      "Limites, vencimentos e saldo negativo avisam uma vez",
      "Avisos ausentes ou repetidos ap\xF3s a primeira verifica\xE7\xE3o",
    ),
    check(
      "alertas",
      "falhas de backup e armazenamento",
      () =>
        operationalAlert("backup")?.type === "backup" &&
        operationalAlert("storage")?.type === "backup" &&
        operationalAlert("indefinido") === null,
      "Mensagens para falhas de c\xF3pia e armazenamento dispon\xEDveis",
      "Tratamento de falha de armazenamento n\xE3o dispon\xEDvel",
    ),
    check(
      "finan\xE7as",
      "entrada sint\xE9tica",
      () => balance({ items: sample.items.slice(0, 1) }) === 200,
      "Receita soma ao saldo",
      "Receita n\xE3o somou",
    ),
    check(
      "finan\xE7as",
      "despesa sint\xE9tica",
      () => balance({ items: sample.items.slice(0, 2) }) === 150,
      "Despesa reduz saldo",
      "Despesa n\xE3o reduziu",
    ),
    check(
      "investimentos",
      "aporte sint\xE9tico",
      () => balance({ items: sample.items.slice(0, 3) }) === 120,
      "Aporte reduz saldo dispon\xEDvel",
      "Aporte n\xE3o reduziu",
    ),
    check(
      "agenda",
      "previsto n\xE3o altera saldo",
      () => balance(sample) === 120,
      "Agendamento preserva saldo",
      "Previsto alterou saldo",
    ),
    check(
      "agenda",
      "m\xEAs v\xE1lido",
      () => /^\d{4}-\d{2}$/.test(month3),
      "M\xEAs local dispon\xEDvel",
      "M\xEAs inv\xE1lido",
    ),
    check(
      "limites",
      "mercado sint\xE9tico",
      () => used(sample, "Mercado", month3) === 50,
      "S\xF3 despesas confirmadas contam",
      "Limite somou valor indevido",
    ),
    check(
      "limites",
      "cart\xE3o sint\xE9tico",
      () => used(sample, "Cart\xE3o de cr\xE9dito", month3) === 0,
      "Categorias separadas",
      "Categorias misturadas",
    ),
    check(
      "categorias",
      "cria\xE7\xE3o sint\xE9tica",
      () => {
        const fixture = categoryFixture(month3);
        return (
          addCategory(fixture, "  Academia  ") === "Academia" &&
          fixture.categories.includes("Academia")
        );
      },
      "Nova categoria criada no cen\xE1rio",
      "Cria\xE7\xE3o de categoria falhou",
    ),
    check(
      "categorias",
      "renomea\xE7\xE3o e hist\xF3rico",
      () => {
        const fixture = categoryFixture(month3);
        renameCategory(fixture, "Mercado", "Compras");
        return (
          fixture.items[0].category === "Compras" &&
          fixture.limits.Compras === 80 &&
          !Object.hasOwn(fixture.limits, "Mercado")
        );
      },
      "Hist\xF3rico e teto acompanham o nome",
      "Renomea\xE7\xE3o n\xE3o preservou v\xEDnculos",
    ),
    check(
      "categorias",
      "exclus\xE3o protegida",
      () => {
        const fixture = categoryFixture(month3);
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
      "Exclus\xE3o indevida no cen\xE1rio",
    ),
    check(
      "limites",
      "novo teto sint\xE9tico",
      () => {
        const fixture = categoryFixture(month3);
        addCategory(fixture, "Academia");
        setLimit(fixture, "Academia", "125.50");
        return fixture.limits.Academia === 125.5;
      },
      "Teto personalizado gravado no cen\xE1rio",
      "Teto personalizado falhou",
    ),
    check(
      "limites",
      "remo\xE7\xE3o de teto preserva categoria",
      () => {
        const fixture = categoryFixture(month3);
        removeLimit(fixture, "Mercado");
        return (
          fixture.categories.includes("Mercado") &&
          !Object.hasOwn(fixture.limits, "Mercado")
        );
      },
      "Categoria permanece dispon\xEDvel e sai do or\xE7amento",
      "Remo\xE7\xE3o do limite n\xE3o foi persistida corretamente",
    ),
    check(
      "categorias",
      "nomes \xFAnicos",
      () =>
        !data2.categories ||
        data2.categories.map((name) => name.toLocaleLowerCase("pt-BR"))
          .length ===
          new Set(
            data2.categories.map((name) => name.toLocaleLowerCase("pt-BR")),
          ).size,
      "Sem categorias repetidas",
      "Categorias duplicadas",
    ),
    check(
      "categorias",
      "v\xEDnculos dos lan\xE7amentos",
      () =>
        !data2.categories ||
        items.every((item) => data2.categories.includes(item.category)),
      "Lan\xE7amentos com categoria v\xE1lida",
      "Lan\xE7amento com categoria ausente",
    ),
    check(
      "limites",
      "valores configurados",
      () =>
        Object.values(data2.limits).every((n) => Number.isFinite(n) && n >= 0),
      "Limites num\xE9ricos",
      "Limite inv\xE1lido",
    ),
    check(
      "armazenamento",
      "grava\xE7\xE3o local",
      () => {
        const key = "__contas_audit__";
        localStorage.setItem(key, "ok");
        const ok = localStorage.getItem(key) === "ok";
        localStorage.removeItem(key);
        return ok;
      },
      "Escrita e leitura conclu\xEDdas",
      "Armazenamento indispon\xEDvel",
    ),
    check(
      "logs",
      "hist\xF3rico acess\xEDvel",
      () => {
        const stored = JSON.parse(
          localStorage.getItem("contas-em-dia-logs-v2") || "[]",
        );
        return Array.isArray(stored);
      },
      "JSON de eventos leg\xEDvel",
      "JSON de eventos ileg\xEDvel",
    ),
  ];
  checks.push(
    result(
      "ambiente",
      "conex\xE3o",
      browserNavigator.onLine ? "ok" : "info",
      browserNavigator.onLine
        ? "Conectado"
        : "Offline; os dados locais continuam acess\xEDveis",
    ),
  );
  checks.push(
    result(
      "pwa",
      "service worker",
      supportsPwaOrigin() && "serviceWorker" in browserNavigator ? "ok" : "info",
      !supportsPwaOrigin() ? "Origem local: instalação do PWA não se aplica" :
        "serviceWorker" in browserNavigator ? "API disponível; registro verificado separadamente" : "Indisponível neste navegador",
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
        : "Som indispon\xEDvel neste navegador",
    ),
  );
  const notificationsAvailable = "Notification" in browserWindow;
  checks.push(
    result(
      "alertas",
      "notifica\xE7\xF5es do sistema",
      notificationsAvailable ? "ok" : "info",
      notificationsAvailable
        ? `API dispon\xEDvel; permiss\xE3o ${browserWindow.Notification?.permission || "unknown"}`
        : "Este navegador n\xE3o oferece notifica\xE7\xF5es do sistema",
    ),
  );
  checks.push(
    result(
      "backup",
      "arquivo no disco",
      "showSaveFilePicker" in browserWindow ? "ok" : "info",
      "showSaveFilePicker" in browserWindow
        ? backupStatus || "Requer v\xEDnculo em Ajustes"
        : "Use exporta\xE7\xE3o manual neste navegador",
    ),
  );
  checks.push(
    result(
      "armazenamento",
      "prote\xE7\xE3o de dados locais",
      options.loadIssue ? "fail" : "ok",
      options.loadIssue
        ? options.loadIssue.backupAvailable
          ? "Dados protegidos; c\xF3pia original dispon\xEDvel para recupera\xE7\xE3o"
          : "Dados protegidos; n\xE3o foi poss\xEDvel guardar a c\xF3pia original"
        : "Nenhuma falha de leitura detectada",
    ),
  );
  return checks.concat(
    auditRegression(),
    auditRC3(),
    auditRC4(),
    auditRC5(),
    auditRC6(),
    auditRC7(),
    auditRC8(),
    auditRC9(),
    auditRC10(),
    auditReports(),
    auditBudget(),
    auditPortfolio(),
    auditRC16(),
  );
}
function auditScreens(screens, parser = new DOMParser()) {
  const checks = [];
  for (const [name, renderScreen] of Object.entries(screens)) {
    try {
      const markup = renderScreen();
      const doc = parser.parseFromString(`<main>${markup}</main>`, "text/html");
      const ids = [...doc.querySelectorAll("[id]")].map((node) => node.id);
      checks.push(
        result(
          "telas",
          `${name}: conte\xFAdo`,
          doc.querySelector("main")?.textContent.trim() ? "ok" : "fail",
          "Conte\xFAdo renderizado",
        ),
      );
      checks.push(
        result(
          "telas",
          `${name}: IDs \xFAnicos`,
          ids.length === new Set(ids).size ? "ok" : "fail",
          ids.length === new Set(ids).size
            ? "Sem IDs repetidos"
            : "IDs repetidos na tela",
        ),
      );
      const required =
        {
          resumo: [
            ".card.highlight",
            "#projection-date",
            "#new",
            "#limits-summary",
          ],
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
            "recorr\xEAncias",
            "controle no formul\xE1rio",
            recurringAvailable ? "ok" : "info",
            recurringAvailable
              ? "Op\xE7\xE3o mensal dispon\xEDvel na tela"
              : "Regras sint\xE9ticas testadas; cria\xE7\xE3o ainda n\xE3o est\xE1 dispon\xEDvel na tela",
          ),
          result(
            "parcelas",
            "controle no formul\xE1rio",
            installmentsAvailable ? "ok" : "info",
            installmentsAvailable
              ? "N\xFAmero de parcelas dispon\xEDvel na tela"
              : "Regras de calend\xE1rio testadas; parcelamento ainda n\xE3o est\xE1 dispon\xEDvel na tela",
          ),
        );
      }
      if (name === "agenda") {
        const count = doc.querySelectorAll(".day[data-date]").length;
        checks.push(
          result(
            "agenda",
            "dias do calend\xE1rio",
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
          `${name}: bot\xF5es nomeados`,
          unnamed ? "fail" : "ok",
          unnamed ? "Bot\xE3o sem nome acess\xEDvel" : "Bot\xF5es com nome",
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "telas",
          `${name}: renderiza\xE7\xE3o`,
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  }
  return checks;
}
function auditLayout(root = document.querySelector("#app")) {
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
          : viewport < 2e3
            ? "desktop"
            : "monitor grande";
  const cards = root.querySelector(".month-cards");
  const grid =
    cards && typeof getComputedStyle === "function"
      ? getComputedStyle(cards).gridTemplateColumns.split(" ").filter(Boolean)
          .length
      : null;
  const expected = viewport <= 760 ? 1 : 3;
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
        ? "Tela atual sem cart\xF5es"
        : `${grid} coluna(s); esperado: ${expected}`,
    ),
    result(
      "layout",
      "largura da tela",
      viewport > 0 ? "ok" : "fail",
      `${viewport}px \xD7 ${globalThis.window?.innerHeight || 0}px`,
    ),
    result(
      "layout",
      "rolagem horizontal",
      overflow > 3 ? "fail" : "ok",
      overflow > 3
        ? `${overflow}px al\xE9m da \xE1rea vis\xEDvel`
        : "Sem transbordamento horizontal",
    ),
    result(
      "layout",
      "conte\xFAdo principal",
      main?.getBoundingClientRect().width > 0 ? "ok" : "fail",
      main ? "\xC1rea principal presente" : "\xC1rea principal ausente",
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
async function auditAsync(data2, backupStatus, options = {}) {
  const browserWindow = globalThis.window || {};
  const browserNavigator = globalThis.navigator || {};
  const checks = auditSync(data2, backupStatus, options);
  const backup = options.backupState || {};
  checks.push(
    ...(await auditEncryptedBackup()),
    ...(await auditVerifiedBackup()),
  );
  if (supportsPwaOrigin() && "indexedDB" in browserWindow)
    checks.push(...(await auditFinancialDB()));
  else
    checks.push(
      result(
        "armazenamento",
        "IDB transações",
        "info",
        "Não executado: exige origem HTTPS ou localhost",
      ),
    );
  try {
    const granted = await authorizeHandle(
      { requestPermission: async () => "granted" },
      { recordState: false, recordEvent: false },
    );
    checks.push(
      result(
        "backup",
        "renova\xE7\xE3o de permiss\xE3o",
        granted ? "ok" : "fail",
        granted
          ? "O fluxo de autoriza\xE7\xE3o respondeu corretamente"
          : "O fluxo de autoriza\xE7\xE3o n\xE3o confirmou permiss\xE3o",
      ),
    );
  } catch (error) {
    checks.push(
      result(
        "backup",
        "renova\xE7\xE3o de permiss\xE3o",
        "fail",
        `${error.name || "Error"}; detalhes omitidos por privacidade`,
      ),
    );
  }
  checks.push(
    result(
      "backup",
      "estado da c\xF3pia em arquivo",
      backup.lastError
        ? "fail"
        : backup.permissionExpired
          ? "info"
          : backup.lastSuccessfulWriteAt
            ? "ok"
            : "info",
      backup.lastError
        ? "A \xFAltima tentativa de grava\xE7\xE3o falhou"
        : backup.permissionExpired
          ? "A autoriza\xE7\xE3o do arquivo precisa ser renovada"
          : backup.lastSuccessfulWriteAt
            ? "\xDAltima c\xF3pia confirmada neste dispositivo"
            : "Nenhuma c\xF3pia em arquivo foi confirmada ainda",
    ),
  );
  if (options.screens && typeof DOMParser !== "undefined")
    checks.push(...auditScreens(options.screens));
  if (typeof document !== "undefined")
    checks.push(...auditLayout(options.root));
  if ("caches" in browserWindow && supportsPwaOrigin()) {
    try {
      const keys = await caches.keys();
      const appBase = new URL("./", globalThis.location.href);
      const expectedCache = `contas-em-dia-${APP_VERSION}-${appBase.pathname}`;
      const own = keys.filter((key) => key === expectedCache);
      checks.push(
        result(
          "pwa",
          "cache offline",
          own.length ? "ok" : "info",
          own.length
            ? `${own.length} cache(s) do aplicativo`
            : "Cache ainda n\xE3o instalado",
        ),
      );
      const current = own.at(-1);
      if (current) {
        const cache = await caches.open(current);
        const cached = await Promise.all(
          [appBase.href, new URL("index.html", appBase).href].map((url) =>
            cache.match(url),
          ),
        );
        checks.push(
          result(
            "pwa",
            "p\xE1gina inicial em cache",
            cached.some(Boolean) ? "ok" : "fail",
            cached.some(Boolean)
              ? "P\xE1gina dispon\xEDvel para abertura offline"
              : "P\xE1gina inicial ausente no cache",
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
        "HTML local: cache de PWA n\xE3o se aplica",
      ),
    );
  }
  if ("serviceWorker" in browserNavigator && supportsPwaOrigin()) {
    try {
      const registration =
        await browserNavigator.serviceWorker.getRegistration();
      checks.push(
        result(
          "atualiza\xE7\xF5es",
          "registro do PWA",
          registration?.active ? "ok" : "info",
          registration?.active
            ? "Service worker ativo"
            : "Ainda n\xE3o h\xE1 vers\xE3o ativa",
        ),
      );
      checks.push(
        result(
          "alertas",
          "notifica\xE7\xE3o persistente",
          registration?.showNotification ? "ok" : "info",
          registration?.showNotification
            ? "O navegador oferece avisos persistentes"
            : "O navegador n\xE3o oferece avisos persistentes neste contexto",
        ),
      );
      checks.push(
        result(
          "atualiza\xE7\xF5es",
          "nova vers\xE3o aguardando",
          "info",
          registration?.waiting
            ? "Atualiza\xE7\xE3o aguardando ativa\xE7\xE3o"
            : "Nenhuma atualiza\xE7\xE3o pendente detectada",
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "atualiza\xE7\xF5es",
          "registro do PWA",
          "fail",
          `${error.name || "Error"}; detalhes omitidos por privacidade`,
        ),
      );
    }
  } else {
    checks.push(
      result(
        "atualiza\xE7\xF5es",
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
        result("backup", "IndexedDB", "ok", "Banco do v\xEDnculo acess\xEDvel"),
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
          "uso do espa\xE7o",
          ratio >= 90 ? "info" : "ok",
          `${ratio}% da cota do navegador em uso`,
        ),
      );
    } catch (error) {
      checks.push(
        result(
          "armazenamento",
          "uso do espa\xE7o",
          "info",
          "Estimativa indispon\xEDvel",
        ),
      );
    }
  }
  return checks;
}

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
  "categories",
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
      time: /* @__PURE__ */ new Date().toISOString(),
      module,
      action,
      level,
      details: meta,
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
function diagnostics(data2, backupStatus = "", options = {}) {
  return auditSync(data2, backupStatus, options);
}
function exportLogs(
  data2,
  backupStatus = "",
  fullChecks2 = null,
  backupState2 = {},
  loadIssue3 = null,
) {
  const checks =
    fullChecks2 || diagnostics(data2, backupStatus, { loadIssue: loadIssue3 });
  const events = records();
  return {
    app: "Contas em Dia",
    version: 4,
    reportSchemaVersion: 4,
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
    generatedAt: /* @__PURE__ */ new Date().toISOString(),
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
      itemCount: Array.isArray(data2?.items) ? data2.items.length : null,
      lastSavedAt: data2?.updatedAt || null,
      backup: {
        linked: backupState2.linked === true,
        permissionExpired: backupState2.permissionExpired === true,
        lastSuccessfulWriteAt: backupState2.lastSuccessfulWriteAt || null,
        lastWriteFailed: !!backupState2.lastError,
      },
      needsDataRecovery: !!loadIssue3,
      originalCopyAvailable: loadIssue3?.backupAvailable === true,
    },
    events,
    methodology: {
      syntheticScenarios:
        "Cenários em memória e, na origem hospedada, banco IndexedDB sintético separado; não modificam lançamentos reais",
      layout: "Medi\xE7\xE3o da tela atualmente aberta",
      screens: "Estrutura HTML gerada para todas as telas",
      updates: "Estado do service worker neste navegador",
    },
    eventCounts: events.reduce((totals, entry) => {
      totals[entry.module] = (totals[entry.module] || 0) + 1;
      return totals;
    }, {}),
  };
}
function captureErrors() {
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

