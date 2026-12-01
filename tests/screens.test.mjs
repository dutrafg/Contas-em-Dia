import test from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "linkedom";
import { createViews } from "../src/modules/views.js";
import { initial } from "../src/core/store.js";
import { auditScreens } from "../src/core/audit.js";

// Disponibiliza o navegador mínimo para renderizar as telas sem alterar dados do usuário.
test("auditoria estrutural percorre todos os módulos e controles essenciais", () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: (key) => memory.delete(key),
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true, userAgent: "Teste" },
  });
  globalThis.window = {};
  globalThis.location = { protocol: "file:" };
  const data = initial();
  data.limits.Lazer = 0;
  let settingsSection = "main";
  const views = createViews({
    data: () => data,
    tab: () => "ajustes",
    settingsSection: () => settingsSection,
    viewMonth: () => "2026-12",
    selected: () => "2026-12-01",
    editId: () => null,
    diskStatus: () => "Sem arquivo",
    checks: () => null,
  });
  const screens = {
    resumo: views.summary,
    lancamentos: views.entries,
    agenda: views.calendar,
    limites: views.limits,
    ajustes: views.settings,
    diagnostico: views.diagnosticPage,
    formulario: views.form,
  };
  const checks = auditScreens(screens, new DOMParser());
  assert.ok(checks.length >= 20);
  assert.deepEqual(
    checks.filter((item) => item.status === "fail"),
    [],
  );
  assert.equal(
    checks.find(
      (item) =>
        item.id === "controle no formulário" && item.module === "recorrências",
    )?.status,
    "ok",
  );
  assert.equal(
    checks.find((item) => item.id === "dias do calendário").detail,
    "31 dia(s) desenhado(s)",
  );
  const limitDocument = new DOMParser().parseFromString(
    `<main>${views.limits()}</main>`,
    "text/html",
  );
  assert.ok(
    [...limitDocument.querySelectorAll(".limit-row")].some(
      (row) => row.querySelector("strong")?.textContent === "Lazer",
    ),
    "limite zerado continua visível no acompanhamento",
  );
  assert.match(views.calendar(), /\+ Agendar para 01\/12\/2026/);
  assert.equal(
    new DOMParser()
      .parseFromString(views.nav(), "text/html")
      .querySelector('[aria-current="page"]')?.dataset.tab,
    "ajustes",
  );
  assert.doesNotMatch(views.nav(), /data-tab="diagnostico"/);
  assert.match(views.settings(), /id="open-diagnostics"/);
  settingsSection = "diagnostico";
  assert.match(views.settings(), /id="settings-back"/);
  const checksWhileDiagnosisIsOpen = auditScreens(
    {
      ajustes: () => views.settings("main"),
      diagnostico: views.diagnosticPage,
    },
    new DOMParser(),
  );
  assert.deepEqual(
    checksWhileDiagnosisIsOpen.filter((item) => item.status === "fail"),
    [],
    "a auditoria continua vendo os controles de Ajustes enquanto Diagnóstico está aberto",
  );
  settingsSection = "main";
  const limitsMarkup = views.limits();
  assert.match(limitsMarkup, /Tirar dos limites/);
  assert.match(limitsMarkup, /id="new-limit-rows"><\/div>/);
  assert.doesNotMatch(limitsMarkup, /data-new-limit=/);
});
