const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const api = require("./load.cjs")(
  path.join(__dirname, "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html"),
);

const market = (id, date, cents, status = "realizado", type = "saida") => ({
  id,
  date,
  cents,
  status,
  type,
  title: "Sintético",
  category: "Mercado",
});

test("Orçamento distingue mês civil, semana, gastos, previstos e aportes", () => {
  const initial = api.initial();
  initial.items = [
    market("a", "2024-12-31", 29),
    market("b", "2025-01-01", 17529),
    market("c", "2025-01-02", 1000, "previsto"),
    market("d", "2025-01-03", 900, "realizado", "investimento"),
  ];
  initial.limits.Mercado = 175;
  const data = api.validate(initial);
  api.weeklyLimit(data, "Mercado", "175.00");
  const report = api.budgetSnapshot(data, "2025-01-01");
  const actual = report.rows.find((x) => x.name === "Mercado");
  assert.equal(report.first, "2024-12-30");
  assert.equal(report.last, "2025-01-05");
  assert.equal(actual.spent, 17529);
  assert.equal(actual.limit - actual.spent, -29);
  assert.equal(actual.planned, 1000);
  assert.equal(actual.weekSpent, 17558);
  assert.equal(actual.weekPlanned, 1000);
  assert.equal(report.months.get("2024-12").get("Mercado").spent, 29);
  assert.equal(api.budgetPeriods("2024-02-29").last, "2024-03-03");
  const notices = Array.from(api.collectAlerts(data, "2025-01-01")).filter(
    (x) => x.type === "limit",
  );
  assert.equal(notices.length, 8);
  assert.equal(
    Array.from(api.collectAlerts(api.validate(data), "2025-01-01")).filter(
      (x) => x.type === "limit",
    ).length,
    0,
  );
  api.renameCategory(data, "Mercado", "Compras");
  assert.equal(
    api
      .budgetSnapshot(api.validate(data), "2025-01-01")
      .rows.find((x) => x.name === "Compras").weekly,
    17500,
  );
  api.removeLimit(data, "Compras");
  const removed = api.validate(data);
  assert.equal(
    removed.weeklyLimitCentsById[data.categoryIds.Compras],
    undefined,
  );
  assert.equal(
    api
      .budgetSnapshot(removed, "2025-01-01")
      .months.get("2025-01")
      .get("Compras").spent,
    17529,
  );
  assert.throws(
    () => api.validate({ ...data, weeklyLimitCentsById: { unknown: 1 } }),
    /Limite semanal/,
  );
  assert.throws(
    () => api.validate({ ...data, weeklyLimitCentsById: null }),
    /Limite semanal/,
  );
});

test("Oráculo de orçamento com 3.000 combinações de datas, valores e situações", () => {
  const seed = 615012;
  let state = seed,
    comparisons = 0;
  const next = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
  const dates = [
    "2024-12-29",
    "2024-12-30",
    "2024-12-31",
    "2025-01-01",
    "2025-01-05",
    "2025-01-06",
    "2025-02-01",
  ];
  const expected = (items, period, status) =>
    items
      .filter(
        (x) => x.type === "saida" && x.status === status && period(x.date),
      )
      .reduce((n, x) => n + BigInt(x.cents), 0n);
  for (let i = 0; i < 3000; i++) {
    const data = api.initial();
    data.items = Array.from({ length: 1 + next(20) }, (_, j) =>
      market(
        String(j),
        dates[next(dates.length)],
        next(3) ? 1 + next(30000) : 99999999900,
        next(2) ? "realizado" : "previsto",
        next(3) ? "saida" : "investimento",
      ),
    );
    const row = api
      .budgetSnapshot(data, "2025-01-01")
      .rows.find((x) => x.name === "Mercado");
    for (const [key, period, status] of [
      ["spent", (d) => d.startsWith("2025-01"), "realizado"],
      ["planned", (d) => d.startsWith("2025-01"), "previsto"],
      ["weekSpent", (d) => d >= "2024-12-30" && d <= "2025-01-05", "realizado"],
      [
        "weekPlanned",
        (d) => d >= "2024-12-30" && d <= "2025-01-05",
        "previsto",
      ],
    ]) {
      assert.equal(BigInt(row[key]), expected(data.items, period, status));
      comparisons++;
    }
  }
  if (process.env.CED_BUDGET_EVIDENCE)
    fs.writeFileSync(
      process.env.CED_BUDGET_EVIDENCE,
      JSON.stringify({ seed, scenarios: 3000, comparisons }) + "\n",
    );
});
