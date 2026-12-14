import { bindBudgetSimulator } from "./modules/budget-simulator.js";
import "./style.css";
import { log as event, captureErrors } from "./core/logger.js";
import { createViews } from "./modules/views.js";
import { bindDiagnosticActions } from "./modules/diagnostic-actions.js";
import {
  bindCategoryPicker,
  bindBudgetEditor,
} from "./modules/category-actions.js";
import {
  read,
  validate as verify,
  persist,
  recover,
  getLoadIssue,
  getQuarantinedData,
} from "./core/store.js";
import {
  handleSet,
  handleGet,
  createWriter,
  readBackupState,
  authorizeHandle,
} from "./modules/backup.js";
import { localISODate } from "./core/dates.js";
import { newId } from "./core/ids.js";
import {
  createInstallments,
  createRecurring,
  materializeRecurring,
  stopRecurring,
  pauseRecurring,
  resumeRecurring,
  cancelFutureInstallments,
  excludeRecurringOccurrence,
} from "./modules/schedules.js";
import { supportsPwaOrigin } from "./core/pwa.js";
import { updateScheduleAvailability } from "./modules/form-rules.js";
import {
  collectAlerts,
  pendingAlerts,
  operationalAlert,
} from "./modules/alerts.js";
captureErrors();
// Devolve a data local no formato usado pelos lançamentos.
const today = () => localISODate();
// Obtém o mês atual para os resumos mensais.
const month = () => today().slice(0, 7);
let data = read(),
  loadIssue = getLoadIssue(),
  tab = "resumo",
  viewMonth = month(),
  selected = today(),
  forecastDate = today(),
  editId = null,
  diskStatus = "Nenhum arquivo vinculado",
  backupState = readBackupState(),
  fullChecks = null,
  categoryDirty = false,
  renderQueued = false,
  storageFailure = false,
  entryFilter = "todos";
let settingsSection = "main";
// Aplica a escolha de cores salva sem depender de rede.
function applyTheme() {
  document.documentElement.dataset.theme = data.uiPreferences?.theme || "auto";
}
applyTheme();
let activeAlerts = visibleAlerts();
let lastRenderedTab = tab;
const startupAlerts = collectAlerts(data, today());
if (startupAlerts.length) persist(data);
// Atualiza previsões pendentes ao abrir o aplicativo, usando IDs determinísticos.
const generatedForecasts = materializeRecurring(data, today());
if (generatedForecasts) {
  event("recorrencias", "forecasts_materialized", "info", {
    count: generatedForecasts,
  });
  persist(data);
}
const writer = createWriter((status) => {
  const hadProblem = backupState.permissionExpired || backupState.lastError;
  diskStatus = status;
  backupState = readBackupState();
  if (status.startsWith("Falha") || status.includes("expirada")) {
    if (!hadProblem) {
      event("alertas", "backup_warning_shown", "warning");
      toast("A cópia em arquivo precisa de atenção. Confira Ajustes.");
    }
  }
  if (!document.querySelector("#editor")?.open) render();
});

// Recalcula avisos atuais e acrescenta apenas problemas operacionais ainda ativos.
function visibleAlerts() {
  const alerts = pendingAlerts(data, today());
  loadIssue = getLoadIssue();
  if (loadIssue)
    alerts.push({
      id: "local-data-recovery",
      type: "storage",
      message:
        "Não foi possível ler seus dados locais. Baixe a cópia guardada ou importe um backup.",
    });
  if (storageFailure) alerts.push(operationalAlert("storage"));
  if (backupState.permissionExpired || backupState.lastError)
    alerts.push(operationalAlert("backup"));
  return alerts.filter(Boolean);
}
// Persiste a alteração e agenda a cópia no arquivo vinculado. Em caso de falha, restaura a última versão salva.
function store(refresh = true) {
  try {
    const newAlerts = collectAlerts(data, today());
    storageFailure = false;
    persist(data);
    writer.write(data);
    activeAlerts = visibleAlerts();
    publishAlerts(newAlerts);
    fullChecks = null;
    if (refresh) render();
    return true;
  } catch (e) {
    data = read();
    loadIssue = getLoadIssue();
    storageFailure = true;
    event("alertas", "storage_warning_shown", "error", {
      errorName: e.name || "Error",
    });
    render();
    toast(
      "Não foi possível salvar neste dispositivo. Libere espaço e tente novamente.",
    );
    return false;
  }
}
// Mostra avisos em tela e usa apenas os meios que a pessoa ativou.
function publishAlerts(alerts) {
  if (!alerts.length) return;
  if (data.alertPreferences?.sound) playAlertSound();
  if (
    data.alertPreferences?.system &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    const body = alerts.map((alert) => alert.message).join(" · ");
    const showSystemNotice = async () => {
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration?.showNotification)
          await registration.showNotification("Contas em Dia", {
            body,
            tag: alerts.map((alert) => alert.id).join("|"),
          });
        else if (Notification.permission === "granted")
          new Notification("Contas em Dia", { body });
      } catch (error) {
        event("alertas", "notification_failed", "warning", {
          errorName: error.name || "Error",
        });
      }
    };
    void showSystemNotice();
  }
}

// Toca um som curto somente depois de uma ação explícita da pessoa.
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
    event("alertas", "sound_unavailable", "warning", {
      errorName: error.name || "Error",
    });
  }
}
const {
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
  forecastDate: () => forecastDate,
  editId: () => editId,
  diskStatus: () => diskStatus,
  backupState: () => backupState,
  loadIssue: () => loadIssue,
  checks: () => fullChecks,
  settingsSection: () => settingsSection,
  alerts: () => activeAlerts,
  entryFilter: () => entryFilter,
});
// Fornece renderizações isoladas para o diagnóstico estrutural de todas as telas.
const auditOptions = () => ({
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
// Monta a tela ativa e reconecta os controles após cada atualização.
function render() {
  if (document.querySelector("#editor")?.open) {
    renderQueued = true;
    return;
  }
  renderQueued = false;
  const app = document.querySelector("#app");
  const sameTab = lastRenderedTab === tab;
  const scrollPosition = sameTab ? window.scrollY : 0;
  const focusedId = document.activeElement?.id || "";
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
    const recoveryNotice = loadIssue
      ? `<section class="panel load-warning" role="alert"><strong>Seus dados locais precisam ser recuperados</strong><p>O aplicativo guardou uma cópia original e bloqueou novas gravações para protegê-la. Baixe essa cópia ou importe um backup válido em Ajustes.</p><div class="actions"><button id="download-corrupt" class="secondary" ${loadIssue.backupAvailable ? "" : "disabled"}>Baixar cópia original</button><button class="primary" data-tab="ajustes">Abrir Ajustes</button></div></section>`
      : "";
    app.innerHTML = `<header><div class="brand"><span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><rect width="48" height="48" rx="14" fill="var(--accent)"/><path d="M14 25.5l7 7L34.5 16.5" fill="none" stroke="var(--on-brand)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><strong>Contas em Dia</strong><small>Tudo em dia, tudo à vista.</small></div></div><span class="connectivity ${navigator.onLine ? "online" : "offline"}" id="online">${navigator.onLine ? "● Online" : "● Offline"}</span></header>${recoveryNotice}<div class="layout">${nav()}<main>${activeAlerts.length ? `<button class="alert-notice" id="show-alerts">${activeAlerts.length === 1 ? "1 item pede atenção" : `${activeAlerts.length} itens pedem atenção`} · ver Resumo</button>` : ""}${tab === "resumo" ? summary() : tab === "lancamentos" ? entries() : tab === "agenda" ? calendar() : tab === "limites" ? limits() : settings()}</main></div><dialog id="editor">${form()}</dialog>`;
    bind();
    lastRenderedTab = tab;
    if (focusedId)
      app
        .querySelector(`#${CSS.escape(focusedId)}`)
        ?.focus({ preventScroll: true });
    if (scrollPosition)
      window.scrollTo({ top: scrollPosition, behavior: "instant" });
  } catch (error) {
    event("ui", "render_failed", "error", {
      module: tab,
      message: error.message,
    });
    app.innerHTML = `<main class="panel" role="alert"><h1>Não foi possível abrir esta tela</h1><p>O erro foi registrado no diagnóstico. Recarregue o aplicativo para tentar novamente.</p><button class="primary" id="reload-app">Recarregar</button></main>`;
    app.querySelector("#reload-app").onclick = () => location.reload();
  }
}
// Mostra uma mensagem curta sobre o resultado de uma ação.
function toast(s) {
  let e = document.querySelector("#toast");
  if (!e) return;
  e.textContent = s;
  e.classList.add("show");
  setTimeout(() => e?.classList.remove("show"), 3500);
}
// Abre o formulário de criação ou edição, com a data escolhida na agenda.
function open(id = null, date = null) {
  event("ui", "editor_opened", "info", { edit: !!id });
  editId = id;
  if (date) selected = date;
  else if (!id) selected = today();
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
// Conecta as ações de salvar e excluir ao formulário de lançamentos.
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
  document.querySelector("#close").onclick = () =>
    document.querySelector("#editor").close();
  document.querySelector("#delete")?.addEventListener("click", () => {
    const item = data.items.find((entry) => entry.id === editId);
    const message = item?.recurringId
      ? "Excluir somente esta ocorrência? Ela não será criada novamente."
      : "Excluir este lançamento?";
    if (confirm(message)) {
      if (item?.recurringId) excludeRecurringOccurrence(data, item);
      data.items = data.items.filter((i) => i.id !== editId);
      event("finance", "entry_deleted");
      document.querySelector("#editor").close();
      store();
    }
  });
  document.querySelector("#entry-form").onsubmit = (e) => {
    e.preventDefault();
    let v = Object.fromEntries(new FormData(e.target)),
      cents = Math.round(Number(v.amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0)
      return toast("Informe um valor válido");
    const previous = data.items.find((item) => item.id === editId) || {};
    let record = {
      ...previous,
      id: editId || newId(),
      title: v.title.trim(),
      type: v.type,
      cents,
      date: v.date,
      status: v.status,
      category: v.category,
      notes: v.notes.trim(),
    };
    if (!record.title) return toast("Informe uma descrição");
    if (Number(v.installments || 1) > 1 && v.recurring)
      return toast(
        "Escolha repetição mensal ou parcelas, não as duas opções juntas",
      );
    if (Number(v.installments || 1) > 1 && record.type !== "saida")
      return toast(
        "Parcelas estão disponíveis para despesas. Altere o tipo para Saída.",
      );
    if (editId)
      data.items = data.items.map((i) => (i.id === editId ? record : i));
    else {
      const count = Number(v.installments || 1);
      if (count > 1) {
        const rows = createInstallments(record, count);
        data.items.push(...rows);
        event("parcelas", "installments_created", "info", { count });
      } else {
        data.items.push(record);
        if (v.recurring) {
          const series = createRecurring(record);
          record.recurringId = series.id;
          data.items[data.items.length - 1].recurringId = series.id;
          data.recurring.push(series);
          materializeRecurring(data, today());
          event("recorrencias", "series_created");
        }
      }
    }
    document.querySelector("#editor").close();
    event("finance", editId ? "entry_updated" : "entry_created", "info", {
      type: v.type,
      status: v.status,
    });
    store();
    toast("Lançamento salvo");
  };
}
// Muda o mês visível sem alterar os lançamentos existentes.
function shift(n) {
  event("calendar", "month_changed", "info", { direction: n });
  let [y, m] = viewMonth.split("-").map(Number);
  let d = new Date(y, m - 1 + n, 1);
  viewMonth = d.toLocaleDateString("en-CA").slice(0, 7);
  selected = viewMonth + "-01";
  render();
}
// Conecta navegação, filtros, calendário, limites, backups e diagnóstico aos controles da tela.
function bind() {
  bindBudgetSimulator(document, event);
  // Reconecta o cancelamento de parcelas após renderizar ou filtrar o histórico.
  const bindInstallmentCancellation = () =>
    document
      .querySelectorAll("[data-cancel-installments]")
      .forEach((button) => {
        button.onclick = () => {
          if (
            !confirm(
              "Cancelar as parcelas futuras? As parcelas realizadas serão mantidas.",
            )
          )
            return;
          const removed = cancelFutureInstallments(
            data,
            button.dataset.cancelInstallments,
            today(),
          );
          event("parcelas", "future_installments_cancelled", "info", {
            count: removed,
          });
          store();
          toast("Parcelas futuras canceladas");
        };
      });
  bindInstallmentCancellation();
  document.querySelector("#show-alerts")?.addEventListener("click", () => {
    tab = "resumo";
    render();
  });
  document.querySelectorAll("[data-tab]").forEach(
    (e) =>
      (e.onclick = () => {
        tab = e.dataset.tab;
        event("ui", "tab_opened", "info", { tab });
        render();
      }),
  );
  document
    .querySelector("#new")
    ?.addEventListener("click", () =>
      tab === "agenda" ? open(null, selected) : open(),
    );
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
        event("calendar", "day_selected");
        render();
      }),
  );
  document.querySelectorAll("[data-recurring]").forEach((button) => {
    button.onclick = () => {
      const series = data.recurring.find(
        (item) => item.id === button.dataset.recurring,
      );
      if (!series) return;
      if (button.dataset.action === "end") {
        if (!confirm("Encerrar esta repetição? O histórico será mantido."))
          return;
        stopRecurring(data, series.id, today());
        event("recorrencias", "series_ended");
      } else {
        const actionText =
          button.dataset.action === "pause" ? "Pausar" : "Retomar";
        if (!confirm(`${actionText} esta repetição mensal?`)) return;
        if (button.dataset.action === "pause")
          pauseRecurring(data, series.id, today());
        else resumeRecurring(data, series.id, today());
        series.paused = button.dataset.action === "pause";
        event(
          "recorrencias",
          series.paused ? "series_paused" : "series_resumed",
        );
      }
      store();
      toast("Repetição atualizada");
    };
  });
  document.querySelector("#open-diagnostics")?.addEventListener("click", () => {
    settingsSection = "diagnostico";
    event("ui", "diagnostic_opened_from_settings");
    render();
  });
  document.querySelector("#settings-back")?.addEventListener("click", () => {
    settingsSection = "main";
    render();
  });
  document.querySelectorAll("[data-alert-pref]").forEach((control) => {
    control.addEventListener("change", () => {
      data.alertPreferences[control.dataset.alertPref] = control.checked;
      event("alertas", "preference_changed", "info", {
        status: control.checked ? "enabled" : "disabled",
      });
      store();
      toast("Preferência de avisos salva");
    });
  });
  document.querySelector("#theme-picker")?.addEventListener("change", (e) => {
    data.uiPreferences ||= {};
    data.uiPreferences.theme = e.target.value;
    applyTheme();
    event("ui", "theme_changed", "info", { status: e.target.value });
    store();
    toast("Aparência atualizada");
  });
  document.querySelector("#test-alert-sound")?.addEventListener("click", () => {
    playAlertSound();
    toast("Este é o som dos avisos");
  });
  document
    .querySelector("#enable-system-notifications")
    ?.addEventListener("click", async () => {
      if (!("Notification" in window))
        return toast("Este navegador não oferece notificações do sistema");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        data.alertPreferences.system = false;
        store();
        return toast("Notificações do sistema não foram autorizadas");
      }
      data.alertPreferences.system = true;
      store();
      toast(
        "Notificações do sistema ativadas. Com o app fechado, o aviso pode não chegar.",
      );
    });
  document.querySelector("#prev")?.addEventListener("click", () => shift(-1));
  document.querySelector("#next")?.addEventListener("click", () => shift(1));
  document
    .querySelector("#projection-date")
    ?.addEventListener("change", (e) => {
      if (!e.target.value) return;
      forecastDate = e.target.value;
      event("finance", "forecast_date_changed");
      render();
    });
  document.querySelector("#filter")?.addEventListener("change", (e) => {
    let f = (entryFilter = e.target.value),
      items = [...data.items]
        .filter(
          (i) =>
            f === "todos" ||
            i.type === f ||
            (f === "previsto" && i.status === "previsto"),
        )
        .sort((a, b) => b.date.localeCompare(a.date));
    document.querySelector("#records").innerHTML = items.length
      ? list(items)
      : empty("Nenhum lançamento encontrado");
    document
      .querySelectorAll("[data-edit]")
      .forEach((b) => (b.onclick = () => open(b.dataset.edit)));
    bindInstallmentCancellation();
  });
  // Entrega a edição do orçamento ao módulo de categorias e limites.
  bindBudgetEditor({ data: () => data, store, toast });
  // Encaminha a varredura e o download ao módulo de diagnóstico.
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
    today,
  });
  document.querySelector("#export")?.addEventListener("click", () => {
    let url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = `contas-em-dia-${today()}.json`;
    a.click();
    event("backup", "exported");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  document.querySelector("#download-corrupt")?.addEventListener("click", () => {
    const snapshot = getQuarantinedData();
    if (typeof snapshot !== "string")
      return toast("A cópia original não está disponível para baixar");
    const url = URL.createObjectURL(
      new Blob([snapshot], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `contas-em-dia-dados-originais-${today()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    event("backup", "corrupt_copy_downloaded");
    toast("Cópia original baixada");
  });
  document
    .querySelector("#import")
    ?.addEventListener("click", () =>
      document.querySelector("#import-file").click(),
    );
  document
    .querySelector("#import-file")
    ?.addEventListener("change", async (e) => {
      try {
        let f = e.target.files[0];
        if (!f || f.size > 20_000_000)
          throw Error("Arquivo vazio ou grande demais");
        let incoming = verify(JSON.parse(await f.text()));
        if (
          confirm(
            loadIssue
              ? `Recuperar os dados usando este backup com ${incoming.items.length} lançamentos? A cópia original continuará disponível até a gravação ser concluída.`
              : `Substituir os dados atuais por ${incoming.items.length} lançamentos?`,
          )
        ) {
          data = loadIssue ? recover(incoming) : incoming;
          loadIssue = getLoadIssue();
          event("backup", "restored", "info", { items: incoming.items.length });
          store();
          toast("Backup restaurado");
        }
      } catch (err) {
        event("backup", "import_failed", "error", { message: err.message });
        toast(err.message);
      } finally {
        e.target.value = "";
      }
    });
  document.querySelector("#link-file")?.addEventListener("click", async () => {
    try {
      if (backupState.permissionExpired) {
        const existingHandle = await handleGet();
        if (existingHandle) {
          if (!(await authorizeHandle(existingHandle)))
            return toast("A autorização não foi concedida. Tente novamente.");
          writer.set(existingHandle);
          const copied = await writer.write(data);
          backupState = readBackupState();
          render();
          return toast(
            copied
              ? "Arquivo autorizado e cópia conferida"
              : "A autorização foi renovada, mas a cópia precisa de atenção",
          );
        }
      }
      if (!window.showSaveFilePicker)
        return toast("Este navegador não oferece acesso direto a arquivos");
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
      writer.set(fileHandle);
      const copied = await writer.write(data);
      event("backup", "file_linked");
      toast(
        copied
          ? "Arquivo vinculado e cópia conferida"
          : "Arquivo vinculado, mas a cópia precisa de atenção",
      );
    } catch (e) {
      if (e.name !== "AbortError")
        toast(
          "Não foi possível autorizar o arquivo. Tente vincular novamente.",
        );
    }
  });
}
window.addEventListener("online", () => {
  event("core", "online");
  render();
});
window.addEventListener("offline", () => {
  event("core", "offline");
  render();
});
handleGet()
  .then((h) => {
    writer.set(h);
    backupState = { ...readBackupState(), linked: !!h };
    event("backup", h ? "handle_loaded" : "no_handle");
    if (h)
      diskStatus =
        "Arquivo vinculado; autorização pode ser necessária após reiniciar";
    render();
  })
  .catch(() => {});
render();
// Registra ativação, instalação de versão nova e falhas do mecanismo offline.
if ("serviceWorker" in navigator && supportsPwaOrigin()) {
  navigator.serviceWorker.addEventListener("controllerchange", () =>
    event("atualizacoes", "controller_changed"),
  );
  navigator.serviceWorker
    .register(new URL(`${import.meta.env.BASE_URL}sw.js`, document.baseURI))
    .then((registration) => {
      event("pwa", "worker_registered", "info", {
        active: !!registration.active,
      });
      registration.addEventListener("updatefound", () =>
        event("atualizacoes", "update_found"),
      );
    })
    .catch((error) =>
      event("pwa", "worker_registration_failed", "error", {
        message: error.message,
      }),
    );
}
// Registra dimensões apenas quando a largura muda, para evitar ruído ao rolar a tela.
let lastViewportWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastViewportWidth) return;
  lastViewportWidth = window.innerWidth;
  event("layout", "viewport_changed", "info", {
    width: lastViewportWidth,
    height: window.innerHeight,
  });
});
