async function boot() {
  captureErrors();
  var today2 = () => localISODate();
  var month2 = () => today2().slice(0, 7);
  var data;
  try {
    data = await initializeFinancialStorage();
  } catch (e) {
    showStorageRecovery(e);
    return;
  }
  let saving = false;
  const channel =
    typeof BroadcastChannel !== "undefined" && storageMode === "indexeddb"
      ? new BroadcastChannel("ced-finance-revision")
      : null;
  if (channel)
    channel.onmessage = () =>
      toast("Dados alterados em outra aba. Recarregue antes de salvar.");
  var loadIssue2 = getLoadIssue();
  var tab = "resumo";
  const portfolioState = { account: null, event: null, page: 0 };
  const [reportFirst, reportLast] = reportPreset("monthly", today2());
  const reportState = {
    options: {
      mode: "monthly",
      first: reportFirst,
      last: reportLast,
      cutoff: today2(),
    },
    report: null,
    page: 0,
    balancePage: 0,
    includeEntries: true,
  };
  var viewMonth = month2();
  var selected = today2();
  // A data do editor não altera o mês nem a seleção da agenda.
  var editorDate = today2();
  var forecastDate = today2();
  var editId = null;
  var diskStatus = "Nenhum arquivo vinculado";
  var backupState = readBackupState();
  var fullChecks = null;
  var categoryDirty = false;
  var renderQueued = false;
  var storageFailure = false;
  var entryFilter = "todos";
  var entryQuery = emptyEntryQuery();
  var dayDetailOpen = false;
  var entryPage = 0;
  var alertPage = 0;
  var dayPage = 0,
    seriesPage = 0;
  var settingsSection = "main";
  const disclosureState = new Map();
  let navResizeObserver;
  const isOpen = (id) => disclosureState.get(id) === true;
  var budgetDirty = false;
  const preferLight = matchMedia("(prefers-color-scheme: light)");
  // A paleta escolhe a identidade e o modo automático obedece ao sistema.
  function applyTheme() {
    const root = document.documentElement.dataset;
    const theme = data.uiPreferences?.theme || "auto";
    root.theme = theme;
    root.scheme =
      theme === "auto" ? (preferLight.matches ? "light" : "dark") : theme;
    const palette = data.uiPreferences?.palette;
    if (PALETTES.includes(palette)) root.palette = palette;
    else root.palette = "esmeralda"; // Paleta padrão usa os mesmos tokens nos dois modos.
  }
  preferLight.addEventListener("change", applyTheme);
  applyTheme();
  var activeAlerts = visibleAlerts();
  var lastRenderedTab = tab;
  var writer = createWriter((status) => {
    const hadProblem = backupState.permissionExpired || backupState.lastError;
    diskStatus = status;
    backupState = readBackupState();
    if (status.startsWith("Falha") || status.includes("expirada")) {
      if (!hadProblem) {
        log("alertas", "backup_warning_shown", "warning");
        toast(
          "A c\xF3pia em arquivo precisa de aten\xE7\xE3o. Confira Ajustes.",
        );
      }
    }
    if (tab === "ajustes" && !document.querySelector("#editor")?.open) render();
  });
  function visibleAlerts() {
    const alerts = pendingAlerts(data, today2());
    loadIssue2 = getLoadIssue();
    if (loadIssue2)
      alerts.push({
        id: "local-data-recovery",
        type: "storage",
        message:
          "N\xE3o foi poss\xEDvel ler seus dados locais. Baixe a c\xF3pia guardada ou importe um backup.",
      });
    if (storageFailure) alerts.push(operationalAlert("storage"));
    if (backupState.permissionExpired || backupState.lastError)
      alerts.push(operationalAlert("backup"));
    return alerts.filter(Boolean);
  }
  async function store(refresh, candidate, restore = false) {
    if (saving) {
      toast("Aguarde a gravação atual.");
      return false;
    }
    saving = true;
    try {
      let newAlerts;
      try {
        // Valida antes de gerar avisos ou tentar escrever. Rejeição de regra de negócio
        // não é uma falha de armazenamento e não deve sujar o histórico.
        try {
          candidate = validate(candidate);
        } catch (error) {
          log("finance", "candidate_rejected", "warn", { errorName: error.name });
          toast(error.message);
          return false;
        }
        newAlerts = collectAlerts(candidate, today2(), { recordEvent: false });
        const previousData = data;
        data = await saveFinancial(candidate, { restore });
        // Identidade estável para os filtros de ambas as consultas. Em uma
        // restauração, elimina o snapshot anterior, mesmo se os IDs coincidirem.
        const remapCategory = oldName => {
          if (!oldName || restore) return "";
          const oldId = previousData.categoryIds?.[oldName];
          return oldId ? data.categories.find(name => data.categoryIds?.[name] === oldId) || "" : "";
        };
        if (entryQuery.category) {
          const oldName = entryQuery.category;
          entryQuery = {...entryQuery, category: remapCategory(oldName)};
          if (entryQuery.category !== oldName) entryPage = 0;
        }
        if (restore) {
          entryQuery = emptyEntryQuery();
          entryFilter = "todos";
          entryPage = seriesPage = 0;
          const [first, last] = reportPreset("monthly", today2());
          Object.assign(reportState, {options: {mode:"monthly", first, last, cutoff:today2()}, report:null, page:0, balancePage:0});
          Object.assign(portfolioState, {account:null, event:null, page:0});
        } else if (reportState.options.category) {
          reportState.options = {...reportState.options, category: remapCategory(reportState.options.category)};
        }
        if (newAlerts.length)
          log("alertas", "alerts_created", "info", { count: newAlerts.length });
        try {
          channel?.postMessage(data.revision);
        } catch {}
        storageFailure = false;
        loadIssue2 = getLoadIssue();
      } catch (e) {
        loadIssue2 = getLoadIssue();
        storageFailure = true;
        log("store", "command_failed", "error", { errorName: e.name });
        toast(financialSaveMessage(e));
        return false;
      }
      try {
        void writer.write(data);
        activeAlerts = visibleAlerts();
        publishAlerts(newAlerts);
        fullChecks = null;
        if (refresh) {
          budgetDirty = false;
          render();
        }
        return true;
      } catch (e) {
        log("ui", "post_commit_failed", "error", { errorName: e.name });
        toast(
          "Dados salvos, mas a atualização da tela ou backup precisa de atenção.",
        );
        return true;
      }
    } finally {
      saving = false;
    }
  }
  function publishAlerts(alerts) {
    if (!alerts.length) return;
    if (data.alertPreferences?.sound) playAlertSound();
    if (
      data.alertPreferences?.system &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      const body = `${alerts.length} aviso(s). Abra o Contas em Dia para conferir.`;
      const showSystemNotice = async () => {
        try {
          const registration = await navigator.serviceWorker?.getRegistration();
          if (registration?.showNotification)
            await registration.showNotification("Contas em Dia", {
              body,
              tag: "contas-em-dia-alertas",
            });
          else if (Notification.permission === "granted")
            new Notification("Contas em Dia", { body });
        } catch (error) {
          log("alertas", "notification_failed", "warning", {
            errorName: error.name || "Error",
          });
        }
      };
      void showSystemNotice();
    }
  }
  function playAlertSound() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error("Audio unavailable");
      const audio = new Audio();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = 660;
      gain.gain.value = 0.08;
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.14);
      oscillator.onended = () => audio.close();
    } catch (error) {
      log("alertas", "sound_unavailable", "warning", {
        errorName: error.name || "Error",
      });
    }
  }
  var {
    nav,
    summary,
    entries,
    calendar,
    limits,
    settings,
    diagnosticPage,
    form,
    list,
    empty,
  } = createViews({
    data: () => data,
    tab: () => tab,
    viewMonth: () => viewMonth,
    selected: () => selected,
    editorDate: () => editorDate,
    forecastDate: () => forecastDate,
    editId: () => editId,
    diskStatus: () => diskStatus,
    backupState: () => backupState,
    loadIssue: () => loadIssue2,
    checks: () => fullChecks,
    settingsSection: () => settingsSection,
    isOpen,
    alerts: () => activeAlerts,
    entryFilter: () => entryFilter,
    entryQuery: () => entryQuery,
    alertPage: () => alertPage,
    entryPage: () => entryPage,
    dayPage: () => dayPage,
    seriesPage: () => seriesPage,
  });
  var auditOptions = () => ({
    screens: {
      resumo: summary,
      lancamentos: entries,
      agenda: calendar,
      limites: limits,
      ajustes: () => settings("main"),
      diagnostico: diagnosticPage,
      formulario: form,
    },
    root: document.querySelector("#app"),
    backupState,
    loadIssue: getLoadIssue(),
  });
  function render() {
    if (
      document.querySelector("#editor")?.open ||
      (tab === "limites" && budgetDirty)
    ) {
      renderQueued = true;
      return;
    }
    renderQueued = false;
    const app = document.querySelector("#app");
    const sameTab = lastRenderedTab === tab;
    // Os grupos voltam ao estado anterior quando a tela é renderizada novamente.
    for (const group of app.querySelectorAll("details[data-keep-open]"))
      disclosureState.set(group.id, group.open);
    const navScroll = app.querySelector("nav")?.scrollLeft || 0;
    const scrollPosition = sameTab ? window.scrollY : 0;
    const focusedId = document.activeElement?.id || "";
    const focusedNav = document.activeElement?.closest("nav button[data-tab]")?.dataset.tab;
    activeAlerts = visibleAlerts();
    if (!document.querySelector("#toast")) {
      const liveRegion = document.createElement("div");
      liveRegion.id = "toast";
      liveRegion.className = "toast";
      liveRegion.setAttribute("role", "status");
      liveRegion.setAttribute("aria-live", "polite");
      document.body.append(liveRegion);
    }
    try {
      const recoveryNotice = loadIssue2
        ? `<section class="panel load-warning" role="alert"><strong>Seus dados locais precisam ser recuperados</strong><p>O aplicativo bloqueou novas gravações para proteger os dados existentes. Baixe a cópia disponível ou importe um backup válido em Ajustes. A cópia original não tem senha.</p><div class="actions"><button id="download-corrupt" class="secondary" ${loadIssue2.backupAvailable ? "" : "disabled"}>Baixar c\xF3pia original</button><button class="primary" data-tab="ajustes">Abrir Ajustes</button></div></section>`
        : "";
      app.innerHTML = `<a class="skip-link" href="#main-content">Ir para o conteúdo</a><header><div class="brand"><span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><rect width="48" height="48" rx="13" fill="var(--accent)"/><path d="M11 32h26M14 26l8 3 12-13m-7 0h7v7" fill="none" stroke="var(--on-brand)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><strong>Contas em Dia</strong><small>v${APP_VERSION}</small></div></div><span class="connectivity ${navigator.onLine ? "online" : "offline"}" id="online">${navigator.onLine ? "\u25CF Online" : "\u25CF Offline"}</span></header>${recoveryNotice}<div class="layout">${nav()}<main id="main-content" data-module="${tab}" tabindex="-1">${tab === "resumo" ? summary() : tab === "lancamentos" ? entries() : tab === "agenda" ? calendar() : tab === "limites" ? limits() : tab === "relatorios" ? reportView(reportState, data.categories, data.revision, isOpen) : tab === "investimentos" ? portfolioView(data, today2(), portfolioState, isOpen) : settings()}</main></div><dialog id="editor" aria-labelledby="editor-title">${form()}</dialog>`;
      navResizeObserver?.disconnect();
      const shell = app.querySelector(".navigation-shell");
      const menu = shell.querySelector("nav");
      const activeItem = menu.querySelector("[aria-current=page]");
      const steps = [...shell.querySelectorAll(".nav-step")];
      const updateNavigation = () => {
        const overflow = matchMedia("(max-width: 760px)").matches &&
          menu.scrollWidth > shell.clientWidth + 1;
        for (const step of steps) step.hidden = !overflow;
        steps[0].setAttribute("aria-disabled", menu.scrollLeft <= 1);
        steps[1].setAttribute("aria-disabled", menu.scrollLeft + menu.clientWidth >= menu.scrollWidth - 1);
      };
      updateNavigation();
      menu.scrollLeft = navScroll;
      if (activeItem && menu.scrollWidth > menu.clientWidth && (!sameTab || navScroll === 0)) {
        const offset = activeItem.getBoundingClientRect().left - menu.getBoundingClientRect().left;
        menu.scrollLeft += offset - (menu.clientWidth - activeItem.offsetWidth) / 2;
      }
      menu.addEventListener("scroll", updateNavigation, { passive: true });
      for (const [index, step] of steps.entries()) {
        step.onclick = () => {
          if (step.getAttribute("aria-disabled") === "true") return;
          const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
          menu.scrollBy({ left: menu.clientWidth * .7 * (index === 0 ? -1 : 1), behavior });
          updateNavigation();
        };
      }
      if (typeof ResizeObserver === "function") {
        navResizeObserver = new ResizeObserver(updateNavigation);
        navResizeObserver.observe(shell);
      }
      updateNavigation();
      const mainHeading = app.querySelector("main h1");
      mainHeading?.setAttribute("tabindex", "-1");
      app.querySelector(".skip-link").addEventListener("click", event => {
        event.preventDefault();
        app.querySelector("#main-content")?.focus();
      });
      bind();
      bindPortfolio(portfolioState, { data: () => data, store, render, toast });
      bindReport(reportState, {
        today: today2,
        render,
        toast,
        readSnapshot: async () => {
          if (getLoadIssue())
            throw Error("Recupere os dados locais antes de gerar o relatório.");
          const snapshot =
            storageMode === "indexeddb" ? await readFinancialCurrent() : read();
          if (!snapshot || getLoadIssue())
            throw Error("Não foi possível consultar a revisão financeira.");
          return snapshot;
        },
      });
      const detail = document.querySelector("#day-detail");
      if (detail && dayDetailOpen) {
        detail.showModal();
        detail.querySelector("#close-day").focus({preventScroll:true});
        const restoreDayFocus = () => {
          if (!detail.isConnected) return;
          dayDetailOpen = false;
          document.querySelector(`[data-date="${selected}"]`)?.focus({preventScroll:true});
        };
        detail.addEventListener("cancel", event => {event.preventDefault();detail.close();restoreDayFocus();});
        detail.addEventListener("close", restoreDayFocus);
      }
      lastRenderedTab = tab;
      if (focusedId)
        app
          .querySelector(`#${CSS.escape(focusedId)}`)
          ?.focus({ preventScroll: true });
      if (focusedNav && !dayDetailOpen) {
        if (sameTab) app.querySelector(`nav [data-tab="${CSS.escape(focusedNav)}"]`)?.focus({preventScroll:true});
        else mainHeading?.focus({preventScroll:true});
      }
      // A troca de módulo sempre começa no topo; renderizações internas mantêm a posição.
      window.scrollTo({ top: scrollPosition, behavior: "instant" });
    } catch (error) {
      log("ui", "render_failed", "error", {
        module: tab,
        message: error.message,
      });
      app.innerHTML = `<main class="panel" role="alert"><h1>N\xE3o foi poss\xEDvel abrir esta tela</h1><p>O erro foi registrado no diagn\xF3stico. Recarregue o aplicativo para tentar novamente.</p><button class="primary" id="reload-app">Recarregar</button></main>`;
      app.querySelector("#reload-app").onclick = () => location.reload();
    }
  }
  let toastTimer;
  function toast(s) {
    let e = document.querySelector("#toast");
    if (!e) return;
    e.textContent = s;
    e.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => e?.classList.remove("show"), 3500);
  }
  function open(id = null, date = null) {
    if (id && data.items.find((item) => item.id === id)?.portfolioEventId)
      return toast("Edite esta transferência em Investimentos.");

    log("ui", "editor_opened", "info", { edit: !!id });
    editId = id;
    editorDate = date || today2();
    document.querySelector("#editor").innerHTML = form();
    const dialog = document.querySelector("#editor");
    dialog.showModal();
    dialog.addEventListener(
      "close",
      () => {
        if (categoryDirty || renderQueued) {
          categoryDirty = false;
          render();
        }
      },
      { once: true },
    );
    document.querySelector('#entry-form [name="title"]').focus();
    bindForm();
  }
  function bindForm() {
    const typeSelect = document.querySelector('#entry-form [name="type"]');
    const scheduleOptions = document.querySelector(".schedule-options");
    const recurringToggle = document.querySelector("#recurring-monthly");
    const installmentCount = document.querySelector('[name="installments"]');
    const syncScheduleOptions = () =>
      updateScheduleAvailability(
        typeSelect?.value,
        scheduleOptions,
        recurringToggle,
        installmentCount,
      );
    typeSelect?.addEventListener("change", syncScheduleOptions);
    syncScheduleOptions();
    bindCategoryPicker({
      data: () => data,
      store,
      toast,
      onChanged: () => {
        categoryDirty = true;
      },
    });
    document.querySelector("#close").onclick = () => {
      if (!saving) document.querySelector("#editor").close();
    };
    document.querySelector("#editor").oncancel = (e) => {
      if (saving) e.preventDefault();
    };
    document.querySelector("#delete")?.addEventListener("click", async () => {
      const item = data.items.find((entry) => entry.id === editId);
      const message = item?.recurringId
        ? "Excluir somente esta ocorr\xEAncia? Ela n\xE3o ser\xE1 criada novamente."
        : "Excluir este lan\xE7amento?";
      if (confirm(message)) {
        const deleted = await commitDraftAsync(
          data,
          (draft) => {
            const draftItem = draft.items.find((entry) => entry.id === editId);
            if (draftItem?.recurringId)
              excludeRecurringOccurrence(draft, draftItem);
            draft.items = draft.items.filter((entry) => entry.id !== editId);
          },
          (draft) => store(false, draft),
        );
        if (!deleted) return;
        log("finance", "entry_deleted");
        document.querySelector("#editor").close();
        render();
      }
    });
    document.querySelector("#entry-form").onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target));
      let cents;
      try {
        cents = decimalCents(v.amount);
      } catch (error) {
        return toast(error.message);
      }
      const record = {
        id: editId || newId(),
        title: v.title.trim(),
        type: v.type,
        cents,
        date: v.date,
        status: v.status,
        category: v.category,
        notes: v.notes.trim(),
      };
      if (!record.title) return toast("Informe uma descri\xE7\xE3o");
      if (Number(v.installments || 1) > 1 && v.recurring)
        return toast(
          "Escolha repeti\xE7\xE3o mensal ou parcelas, n\xE3o as duas op\xE7\xF5es juntas",
        );
      if (Number(v.installments || 1) > 1 && record.type !== "saida")
        return toast(
          "Parcelas est\xE3o dispon\xEDveis para despesas. Altere o tipo para Sa\xEDda.",
        );
      const count = Number(v.installments || 1);
      try {
        const saved = await commitDraftAsync(
          data,
          (draft) => {
            const previous =
              draft.items.find((item) => item.id === editId) || {};
            const nextRecord = { ...previous, ...record };
            delete nextRecord.categoryId;
            if (editId) {
              if (previous.recurringId && v.scope && v.scope !== "one") {
                editRecurringTerms(draft, previous, nextRecord, v.scope);
                return;
              }
              draft.items = draft.items.map((item) =>
                item.id === editId ? nextRecord : item,
              );
              return;
            }
            if (count > 1) {
              draft.items.push(...createInstallments(nextRecord, count));
              return;
            }
            draft.items.push(nextRecord);
            if (v.recurring) {
              const series = createRecurring(nextRecord);
              nextRecord.recurringId = series.id;
              draft.recurring.push(series);
              materializeRecurring(draft, today2());
            }
          },
          (draft) => store(false, draft),
        );
        if (!saved) return;
      } catch (error) {
        toast(error.message);
        return;
      }
      if (!editId && count > 1)
        log("parcelas", "installments_created", "info", { count });
      if (!editId && v.recurring) log("recorrencias", "series_created");
      document.querySelector("#editor").close();
      log("finance", editId ? "entry_updated" : "entry_created", "info", {
        type: v.type,
        status: v.status,
      });
      render();
      toast("Lan\xE7amento salvo");
    };
  }
  function shift(n) {
    log("calendar", "month_changed", "info", { direction: n });
    let [y, m] = viewMonth.split("-").map(Number);
    let d = new Date(y, m - 1 + n, 1);
    if (d.getFullYear() < 100 || d.getFullYear() > 9999) return;
    dayPage = 0;
    viewMonth = localISODate(d).slice(0, 7);
    selected = viewMonth + "-01";
    render();
  }
  function bind() {
    const bindInstallmentCancellation = () =>
      document
        .querySelectorAll("[data-cancel-installments]")
        .forEach((button) => {
          button.onclick = async () => {
            if (
              !confirm(
                "Cancelar as parcelas futuras? As parcelas realizadas ser\xE3o mantidas.",
              )
            )
              return;
            const draft = structuredClone(data);
            const removed = cancelFutureInstallments(
              draft,
              button.dataset.cancelInstallments,
              today2(),
            );
            log("parcelas", "future_installments_cancelled", "info", {
              count: removed,
            });
            if (await store(true, draft)) toast("Parcelas futuras canceladas");
          };
        });
    bindInstallmentCancellation();
    document.querySelectorAll("[data-tab]").forEach(
      (e) =>
        (e.onclick = () => {
          if (saving) return;
          if (tab === "limites" && budgetDirty && e.dataset.tab === tab) return;
          if (
            tab === "limites" &&
            budgetDirty &&
            e.dataset.tab !== tab &&
            !confirm("Descartar alterações de limites ainda não salvas?")
          )
            return;
          budgetDirty = false;
          dayDetailOpen = false;
          tab = e.dataset.tab;
          log("ui", "tab_opened", "info", { tab });
          render();
        }),
    );
    document
      .querySelector("#new")
      ?.addEventListener("click", () =>
        tab === "agenda" ? open(null, selected) : open(),
      );
    document.querySelector("#view-day")?.addEventListener("click", () => {dayDetailOpen=true;render();});
    document.querySelector("#close-day")?.addEventListener("click", () => {dayDetailOpen=false;document.querySelector("#day-detail")?.close();document.querySelector(`[data-date="${selected}"]`)?.focus({preventScroll:true});});
    document
      .querySelector("#add-day")
      ?.addEventListener("click", () => open(null, selected));
    document
      .querySelectorAll("[data-edit]")
      .forEach((e) => (e.onclick = () => open(e.dataset.edit)));
    document.querySelectorAll("[data-date]").forEach(
      (e) =>
        (e.onclick = () => {
          selected = e.dataset.date;
          dayDetailOpen = true;
          dayPage = 0;
          log("calendar", "day_selected");
          render();
        }),
    );
    document.querySelectorAll("[data-recurring]").forEach((button) => {
      button.onclick = async () => {
        try {
          const draft = structuredClone(data);
          const series = draft.recurring.find(
            (item) => item.id === button.dataset.recurring,
          );
          if (!series) return;
          if (button.dataset.action === "end") {
            if (
              !confirm(
                "Encerrar esta repeti\xE7\xE3o? O hist\xF3rico ser\xE1 mantido.",
              )
            )
              return;
            stopRecurring(draft, series.id, today2());
            log("recorrencias", "series_ended");
          } else {
            const actionText =
              button.dataset.action === "pause" ? "Pausar" : "Retomar";
            if (!confirm(`${actionText} esta repeti\xE7\xE3o mensal?`)) return;
            if (button.dataset.action === "pause")
              pauseRecurring(draft, series.id, today2());
            else resumeRecurring(draft, series.id, today2());
            series.paused = button.dataset.action === "pause";
            log(
              "recorrencias",
              series.paused ? "series_paused" : "series_resumed",
            );
          }
          if (await store(true, draft)) toast("Repeti\xE7\xE3o atualizada");
        } catch (error) {
          toast(error.message);
          log("recorrencias", "change_failed", "error", {
            errorName: error.name,
          });
        }
      };
    });
    document
      .querySelector("#open-diagnostics")
      ?.addEventListener("click", () => {
        settingsSection = "diagnostico";
        log("ui", "diagnostic_opened_from_settings");
        render();
      });
    document.querySelector("#settings-back")?.addEventListener("click", () => {
      settingsSection = "main";
      render();
    });
    document.querySelectorAll("[data-alert-pref]").forEach((control) => {
      control.addEventListener("change", async () => {
        const draft = structuredClone(data);
        draft.alertPreferences[control.dataset.alertPref] = control.checked;
        log("alertas", "preference_changed", "info", {
          status: control.checked ? "enabled" : "disabled",
        });
        if (await store(true, draft)) toast("Prefer\xEAncia de avisos salva");
      });
    });
    document
      .querySelector("#palette-picker")
      ?.addEventListener("change", async (event) => {
        const draft = structuredClone(data);
        draft.uiPreferences.palette = event.target.value;
        if (await store(false, draft)) {
          log("ui", "palette_changed", "info");
          applyTheme();
          render();
          toast("Paleta atualizada");
        }
      });
    document
      .querySelector("#theme-picker")
      ?.addEventListener("change", async (e) => {
        const draft = structuredClone(data);
        draft.uiPreferences || (draft.uiPreferences = {});
        draft.uiPreferences.theme = e.target.value;
        log("ui", "theme_changed", "info", { status: e.target.value });
        if (await store(true, draft)) toast("Apar\xEAncia atualizada");
        applyTheme();
      });
    document
      .querySelector("#test-alert-sound")
      ?.addEventListener("click", () => {
        playAlertSound();
        toast("Este \xE9 o som dos avisos");
      });
    document
      .querySelector("#enable-system-notifications")
      ?.addEventListener("click", async () => {
        if (!("Notification" in window))
          return toast(
            "Este navegador n\xE3o oferece notifica\xE7\xF5es do sistema",
          );
        const permission = await Notification.requestPermission();
        const draft = structuredClone(data);
        if (permission !== "granted") {
          draft.alertPreferences.system = false;
          await store(true, draft);
          return toast(
            "Notifica\xE7\xF5es do sistema n\xE3o foram autorizadas",
          );
        }
        draft.alertPreferences.system = true;
        if (!(await store(true, draft))) return;
        toast(
          "Notifica\xE7\xF5es do sistema ativadas. Com o app fechado, o aviso pode n\xE3o chegar.",
        );
      });
    document.querySelector("#calendar-today")?.addEventListener("click", () => {
      selected = today2(); viewMonth = selected.slice(0,7); dayPage = 0; dayDetailOpen = false; render();
      document.querySelector("#calendar-today")?.focus({preventScroll:true});
    });
    document.querySelector("#prev")?.addEventListener("click", () => shift(-1));
    document.querySelector("#next")?.addEventListener("click", () => shift(1));
    document.querySelector('#coverage-months')?.addEventListener('change', async event => {
      const value = Number(event.target.value);
      if (![3, 6, 9, 12].includes(value)) return;
      const draft = structuredClone(data);
      draft.uiPreferences.coverageMonths = value;
      if (await store(true, draft)) log('finance', 'reserve_coverage_changed');
    });
    document
      .querySelector("#projection-date")
      ?.addEventListener("change", (e) => {
        const candidate = e.target.value;
        if (!isProjectionDate(candidate, today2())) {
          e.target.value = forecastDate;
          log("finance", "forecast_date_rejected", "warning");
          toast("Informe uma data de projeção válida a partir de hoje.");
          return;
        }
        forecastDate = candidate;
        log("finance", "forecast_date_changed");
        render();
      });
    document.querySelectorAll("[data-alert-page]").forEach(
      (b) =>
        (b.onclick = () => {
          alertPage = Number(b.dataset.alertPage);
          render();
        }),
    );
    document.querySelectorAll("[data-day-page]").forEach(
      (b) =>
        (b.onclick = () => {
          dayPage = Number(b.dataset.dayPage);
          render();
          document.querySelector("#day-page-status")?.focus();
        }),
    );
    document.querySelectorAll("[data-series-page]").forEach(
      (b) =>
        (b.onclick = () => {
          seriesPage = Number(b.dataset.seriesPage);
          render();
          document.querySelector("#series-page-status")?.focus();
        }),
    );
    document.querySelectorAll("[data-entry-page]").forEach(
      (b) =>
        (b.onclick = () => {
          entryPage = Number(b.dataset.entryPage);
          render();
          document.querySelector("#entry-page-status")?.focus();
        }),
    );
    document.querySelector("#filter")?.addEventListener("change", (e) => {
      entryFilter = e.target.value;
      entryPage = 0;
      render();
    });
    document.querySelector("#entry-search")?.addEventListener("submit", e => {
      e.preventDefault();
      const q = Object.fromEntries(new FormData(e.currentTarget));
      if(q.first && q.last && q.first > q.last) return toast("O início deve ser anterior ao fim.");
      try { if(q.amount) decimalCents(q.amount); } catch(error) {return toast(error.message);}
      q.text = q.text.trim(); entryQuery = q; entryPage = 0; render();
    });
    document.querySelector("#clear-entry-search")?.addEventListener("click", () => {entryQuery=emptyEntryQuery(); entryFilter="todos"; entryPage=0; render();});
    bindBudgetEditor({
      data: () => data,
      store,
      toast,
      canChangeCategory: () =>
        !budgetDirty ||
        confirm(
          "Descartar alterações de limites não salvas ao atualizar categorias?",
        ),
    });
    document.querySelector("#limit-form")?.addEventListener("input", () => {
      budgetDirty = true;
    });
    document.querySelector("#limit-form")?.addEventListener("click", (e) => {
      if (e.target.closest("#add-limit-row,[data-remove-limit]"))
        budgetDirty = true;
    });
    bindDiagnosticActions({
      data: () => data,
      diskStatus: () => diskStatus,
      backupState: () => backupState,
      auditOptions,
      setChecks: (checks) => {
        fullChecks = checks;
      },
      render,
      toast,
      today: today2,
    });
    document
      .querySelector("#check-update")
      ?.addEventListener("click", async () => {
        try {
          if (!supportsPwaOrigin() || !navigator.serviceWorker)
            return toast("Atualização requer PWA hospedada.");
          const reg = await navigator.serviceWorker.getRegistration();
          if (!reg) return toast("Service worker ainda não instalado.");
          await reg.update();
          if (reg.waiting && confirm("Aplicar a atualização e recarregar?")) {
            if (saving || budgetDirty || document.querySelector("dialog[open]"))
              return toast("Salve ou feche os formulários antes de atualizar.");
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              () => location.reload(),
              { once: true },
            );
            reg.waiting.postMessage({ type: "ACTIVATE_UPDATE" });
          } else
            toast(
              reg.waiting
                ? "Atualização disponível"
                : "Verificação solicitada. A instalação pode levar alguns instantes.",
            );
        } catch (e) {
          toast("Não foi possível verificar a atualização.");
        }
      });
    document
      .querySelector("#history-backup")
      ?.addEventListener("click", async () => {
        try {
          const snapshots = await previousSnapshots();
          if (!snapshots.length)
            return toast("Nenhuma versão anterior disponível.");
          const selectedIndex =
            snapshots.length === 1
              ? 1
              : Number(
                  prompt(
                    "Escolha a versão para baixar:\n" +
                      snapshots
                        .map(
                          (s, i) =>
                            `${i + 1}. revisão ${s.revision} (${s.updatedAt || "inicial"})`,
                        )
                        .join("\n"),
                    "1",
                  ),
                );
          if (
            !Number.isInteger(selectedIndex) ||
            selectedIndex < 1 ||
            selectedIndex > snapshots.length
          )
            return;
          const snapshot = snapshots[selectedIndex - 1];
          downloadLocalFile(
            new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }),
            `contas-em-dia-revisao-${snapshot.revision}.json`,
          );
        } catch (e) {
          toast("Falha ao consultar histórico");
        }
      });
    document
      .querySelector("#export-encrypted")
      ?.addEventListener("click", async () => {
        if (loadIssue2) return toast("Recupere os dados antes de exportar.");
        try {
          const password = await backupPassword(true);
          if (password === null) return;
          const envelope = await encryptBackup(data, password);
          downloadLocalFile(
            new Blob([JSON.stringify(envelope)], { type: "application/json" }),
            `contas-em-dia-protegido-${today2()}.json`,
          );
          toast("Backup protegido gerado");
        } catch (e) {
          toast(e.message);
        }
      });
    document
      .querySelector("#export-verified")
      ?.addEventListener("click", async () => {
        if (loadIssue2) return toast("Recupere os dados antes de exportar.");
        try {
          const envelope = await verifiedBackup(data);
          downloadLocalFile(
            new Blob([JSON.stringify(envelope)], { type: "application/json" }),
            `contas-em-dia-verificado-${today2()}.json`,
          );
          toast("Backup verificado gerado");
        } catch (e) {
          toast(e.message);
        }
      });
    document.querySelector("#export")?.addEventListener("click", () => {
      if (loadIssue2)
        return toast("Recupere os dados ou baixe a cópia original primeiro.");
      downloadLocalFile(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
        `contas-em-dia-${today2()}.json`,
      );
      log("backup", "exported");
    });
    document
      .querySelectorAll("#download-corrupt, #download-retained-copy")
      .forEach(button => button.addEventListener("click", () => {
        const snapshot = getQuarantinedData();
        if (typeof snapshot !== "string")
          return toast(
            "A c\xF3pia original n\xE3o est\xE1 dispon\xEDvel para baixar",
          );
        downloadLocalFile(
          new Blob([snapshot], { type: "application/json" }),
          `contas-em-dia-dados-originais-${today2()}.json`,
        );
        log("backup", "corrupt_copy_downloaded");
        toast("C\xF3pia original baixada");
      }));
    document
      .querySelector("#import")
      ?.addEventListener("click", () =>
        document.querySelector("#import-file").click(),
      );
    document
      .querySelector("#import-file")
      ?.addEventListener("change", async (e) => {
        try {
          const expectedRevision = data.revision;
          let f = e.target.files[0];
          if (!f || f.size > 160e6)
            throw Error("Arquivo vazio ou grande demais");
          let parsed = JSON.parse(await f.text());
          if (parsed?.format === "ced-encrypted-v1") {
            const password = await backupPassword(false);
            if (password === null) return;
            parsed = await decryptBackup(parsed, password);
          }
          if (parsed?.format === "ced-verified-v1")
            parsed = await readVerifiedBackup(parsed);
          let incoming = validate(parsed);
          if (data.revision !== expectedRevision)
            throw Error(
              "Os dados mudaram durante a leitura do backup. Confirme a importação novamente.",
            );
          if (
            confirm(
              loadIssue2
                ? `Recuperar os dados usando este backup com ${incoming.items.length} lan\xE7amentos? A c\xF3pia original continuar\xE1 dispon\xEDvel at\xE9 a grava\xE7\xE3o ser conclu\xEDda.`
                : `Substituir os dados atuais por ${incoming.items.length} lan\xE7amentos?`,
            )
          ) {
            incoming.revision = expectedRevision;
            if (!(await store(true, incoming, true))) return;
            log("backup", "restored", "info", { items: incoming.items.length });
            toast("Backup restaurado");
          }
        } catch (err) {
          log("backup", "import_failed", "error", { message: err.message });
          toast(err.message);
        } finally {
          e.target.value = "";
        }
      });
    document
      .querySelector("#link-file")
      ?.addEventListener("click", async () => {
        try {
          if (loadIssue2)
            return toast(
              "Recupere os dados antes de vincular ou atualizar um backup externo.",
            );
          if (backupState.permissionExpired) {
            const existingHandle = await handleGet();
            if (existingHandle) {
              if (!(await authorizeHandle(existingHandle)))
                return toast(
                  "A autoriza\xE7\xE3o n\xE3o foi concedida. Tente novamente.",
                );
              backupBindingChanged = true;
              writer.set(existingHandle);
              const copied2 = await writer.write(data);
              backupState = readBackupState();
              render();
              return toast(
                copied2
                  ? "Arquivo autorizado e c\xF3pia conferida"
                  : "A autoriza\xE7\xE3o foi renovada, mas a c\xF3pia precisa de aten\xE7\xE3o",
              );
            }
          }
          if (!window.showSaveFilePicker)
            return toast(
              "Este navegador n\xE3o oferece acesso direto a arquivos",
            );
          const fileHandle = await showSaveFilePicker({
            suggestedName: "contas-em-dia-backup.json",
            types: [
              {
                description: "Backup JSON",
                accept: { "application/json": [".json"] },
              },
            ],
          });
          await handleSet(fileHandle);
          backupBindingChanged = true;
          writer.set(fileHandle);
          const copied = await writer.write(data);
          log("backup", "file_linked");
          toast(
            copied
              ? "Arquivo vinculado e c\xF3pia conferida"
              : "Arquivo vinculado, mas a c\xF3pia precisa de aten\xE7\xE3o",
          );
        } catch (e) {
          if (e.name !== "AbortError")
            toast(
              "N\xE3o foi poss\xEDvel autorizar o arquivo. Tente vincular novamente.",
            );
        }
      });
  }
  function updateConnectivity() {
    const node = document.querySelector("#online");
    if (node) {
      node.className =
        "connectivity " + (navigator.onLine ? "online" : "offline");
      node.textContent = navigator.onLine ? "● Online" : "● Offline";
    }
  }
  window.addEventListener("storage", (event) => {
    if (event.key === KEY || event.key === null)
      toast("Dados alterados em outra aba. Recarregue antes de salvar.");
  });
  window.addEventListener("online", () => {
    log("core", "online");
    updateConnectivity();
  });
  window.addEventListener("offline", () => {
    log("core", "offline");
    updateConnectivity();
  });
  let startupChanged = false;
  let backupBindingChanged = false;
  if (!loadIssue2) {
    try {
      const draft = structuredClone(data);
      const date = today2();
      const generated = materializeRecurring(draft, date);
      const alerts = collectAlerts(draft, date, { recordEvent: false });
      if (generated || alerts.length) {
        data = await saveFinancial(draft);
        try {
          channel?.postMessage(data.revision);
        } catch {}
        startupChanged = true;
        activeAlerts = visibleAlerts();
      }
    } catch (error) {
      storageFailure = true;
      log("store", "startup_failed", "error", { errorName: error.name });
    }
  }
  handleGet()
    .then((h) => {
      if (backupBindingChanged) return;
      writer.set(h);
      backupState = { ...readBackupState(), linked: !!h };
      log("backup", h ? "handle_loaded" : "no_handle");
      if (
        h &&
        (startupChanged ||
          backupState.lastError ||
          backupState.permissionExpired ||
          backupState.lastSuccessfulRevision !== data.revision) &&
        !loadIssue2 &&
        !storageFailure
      )
        void writer.write(data);
      if (h)
        diskStatus =
          "Arquivo vinculado; autoriza\xE7\xE3o pode ser necess\xE1ria ap\xF3s reiniciar";
      if (tab === "ajustes") render();
    })
    .catch(() => {});
  render();
  if ("serviceWorker" in navigator && supportsPwaOrigin()) {
    navigator.serviceWorker.addEventListener("controllerchange", () =>
      log("atualizacoes", "controller_changed"),
    );
    navigator.serviceWorker
      .register(new URL(`${"./"}sw.js`, document.baseURI))
      .then((registration) => {
        log("pwa", "worker_registered", "info", {
          active: !!registration.active,
        });
        registration.addEventListener("updatefound", () =>
          log("atualizacoes", "update_found"),
        );
      })
      .catch((error) =>
        log("pwa", "worker_registration_failed", "error", {
          message: error.message,
        }),
      );
  }
  let checkedDay = today2();
  async function refreshDay() {
    const date = today2();
    if (
      date === checkedDay ||
      loadIssue2 ||
      document.querySelector("#editor")?.open ||
      budgetDirty ||
      saving
    )
      return;
    try {
      if (forecastDate < date) forecastDate = date;
      const draft = structuredClone(data);
      const generated = materializeRecurring(draft, date);
      const alerts = collectAlerts(draft, date, { recordEvent: false });
      if (generated || alerts.length) {
        draft.alertMarkers = data.alertMarkers.slice();
        if (!(await store(true, draft))) return;
      } else render();
      checkedDay = date;
    } catch (e) {
      log("core", "day_refresh_failed", "error", { errorName: e.name });
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshDay();
  });
  window.addEventListener("focus", refreshDay);
  setInterval(refreshDay, 60000);
  var lastViewportWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastViewportWidth) return;
    lastViewportWidth = window.innerWidth;
    log("layout", "viewport_changed", "info", {
      width: lastViewportWidth,
      height: window.innerHeight,
    });
  });
}
