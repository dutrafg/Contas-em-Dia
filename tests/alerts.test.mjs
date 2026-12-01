import test from "node:test";
import assert from "node:assert/strict";
import { collectAlerts } from "../src/modules/alerts.js";

// Usa armazenamento descartável para exercitar os registros técnicos de teste.
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
};

// Confere os avisos de limite e evita repetir o mesmo marco no mês.
test("avisa 25, 50, 75 e 100 por categoria e mês, apenas uma vez", () => {
  const data = {
    limits: { Mercado: 800 },
    alertPreferences: { limits: true, due: false, negative: false },
    alertMarkers: [],
    items: [
      {
        id: "gasto",
        type: "saida",
        status: "realizado",
        category: "Mercado",
        date: "2026-12-01",
        cents: 80000,
      },
    ],
  };
  assert.deepEqual(
    collectAlerts(data, "2026-12-01").map((alert) => alert.id),
    [25, 50, 75, 100].map((percent) => `limit:2026-12:Mercado:${percent}`),
  );
  assert.deepEqual(collectAlerts(data, "2026-12-02"), []);
});

// Confere lembretes de vencimento e saldo negativo sem guardar dados pessoais no log.
test("avisa contas atrasadas e saldo previsto negativo uma vez", () => {
  const data = {
    limits: {},
    alertPreferences: { limits: false, due: true, negative: true },
    alertMarkers: [],
    items: [
      {
        id: "conta",
        type: "saida",
        status: "previsto",
        category: "Contas",
        date: "2026-11-30",
        cents: 50000,
      },
    ],
  };
  const alerts = collectAlerts(data, "2026-12-01");
  assert.equal(alerts.filter((alert) => alert.type === "overdue").length, 1);
  assert.equal(alerts.filter((alert) => alert.type === "negative").length, 1);
  assert.deepEqual(collectAlerts(data, "2026-12-01"), []);
});

// Permite um aviso separado caso uma conta passe de próxima para vencida.
test("um vencimento pode gerar aviso próximo e, depois, aviso atrasado", () => {
  const data = {
    limits: {},
    alertPreferences: { limits: false, due: true, negative: false },
    alertMarkers: [],
    items: [
      {
        id: "conta",
        type: "saida",
        status: "previsto",
        date: "2026-12-03",
        cents: 1000,
      },
    ],
  };
  assert.match(
    collectAlerts(data, "2026-12-01")[0].message,
    /vence em 03\/12\/2026/,
  );
  assert.match(
    collectAlerts(data, "2026-12-04")[0].message,
    /venceu em 03\/12\/2026/,
  );
});
