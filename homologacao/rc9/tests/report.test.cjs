const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const api = require("./load.cjs")(
  process.env.CED_MUTATION_HTML ||
    path.join(__dirname, "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html"),
);
const reportOptions = {
  first: "2026-12-01",
  last: "2026-12-31",
  cutoff: "2026-12-10",
  category: "",
  type: "",
  status: "",
};
const fixture = () =>
  structuredClone(require("./fixtures/backup-rc10-report.json"));
const evidence = [];
const stats = process.env.CED_REPORT_EVIDENCE;

test("Relatório de referência preserva semântica e recortes", () => {
  const data = fixture(),
    before = JSON.stringify(data);
  const report = api.buildFinancialReport(data, reportOptions);
  assert.deepEqual(
    ["opening", "entrada", "saida", "investimento", "closing", "projected"].map(
      (k) => report.totals[k],
    ),
    [50000, 300000, 62609, 30000, 257391, 257390],
  );
  assert.equal(report.rows.length, 5);
  assert.equal(report.planned.saida, 1);
  assert.equal(report.totals.categories.get("Mercado"), 17529);
  for (const options of [
    { category: "Mercado" },
    { type: "investimento" },
    { status: "previsto" },
  ]) {
    const restricted = api.buildFinancialReport(data, {
      ...reportOptions,
      ...options,
    });
    assert.equal(restricted.totals.closing, 257391);
    assert.equal(restricted.rows.length, 1);
  }
  const empty = api.buildFinancialReport(data, {
    ...reportOptions,
    first: "2026-01-01",
    last: "2026-01-31",
  });
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.totals.closing, 0);
  assert.equal(empty.balances.length, 0);
  assert.throws(() =>
    api.buildFinancialReport(data, { ...reportOptions, last: "2026-02-29" }),
  );
  assert.throws(() =>
    api.buildFinancialReport(data, {
      ...reportOptions,
      status: "desconhecido",
    }),
  );
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(Array.from(api.reportPreset("monthly", "2024-02-29")), [
    "2024-02-01",
    "2024-02-29",
  ]);
  assert.deepEqual(Array.from(api.reportPreset("annual", "2024-02-29")), [
    "2024-01-01",
    "2024-12-31",
  ]);
});

test("Oráculo independente de relatório", () => {
  const seed = 270531;
  let state = seed,
    assertions = 0;
  const rand = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
  const dates = [
    "2023-12-31",
    "2024-01-01",
    "2024-02-28",
    "2024-02-29",
    "2024-03-01",
    "2024-12-31",
    "2025-01-01",
  ];
  const types = ["entrada", "saida", "investimento"],
    categories = ["Mercado", "Outros"];
  const compare = (actual, expected) => {
    assert.equal(actual, expected);
    assertions++;
  };
  const delta = (r) => BigInt(r.cents) * (r.type === "entrada" ? 1n : -1n);
  const sum = (items, fn) => items.reduce((n, r) => n + fn(r), 0n);
  for (let i = 0; i < 1000; i++) {
    const start = rand(dates.length),
      end = start + rand(dates.length - start);
    const first = dates[start],
      last = dates[end],
      cutoff = dates[rand(dates.length)];
    const category = ["", ...categories][rand(3)],
      type = ["", ...types][rand(4)],
      status = ["", "realizado", "previsto"][rand(3)];
    const items = Array.from({ length: 3 + rand(44) }, (_, index) => ({
      id: "t" + index,
      title: "Teste",
      date: dates[rand(dates.length)],
      cents: rand(7) === 0 ? 99999999900 : 1 + rand(100000),
      type: types[rand(3)],
      status: rand(2) ? "realizado" : "previsto",
      category: categories[rand(2)],
    }));
    const data = { items, categories, revision: i };
    const r = api.buildFinancialReport(data, {
      first,
      last,
      cutoff,
      category,
      type,
      status,
    });
    const inPeriod = items.filter((x) => x.date >= first && x.date <= last);
    const realized = items.filter((x) => x.status === "realizado");
    const actual = inPeriod.filter((x) => x.status === "realizado");
    const planned = inPeriod.filter((x) => x.status === "previsto");
    const filtered = inPeriod.filter(
      (x) =>
        (!category || x.category === category) &&
        (!type || x.type === type) &&
        (!status || x.status === status),
    );
    compare(
      BigInt(r.totals.opening),
      sum(
        realized.filter((x) => x.date < first),
        delta,
      ),
    );
    compare(
      BigInt(r.totals.closing),
      sum(
        realized.filter((x) => x.date <= last),
        delta,
      ),
    );
    compare(
      BigInt(r.totals.projected),
      sum(
        items.filter((x) => x.date <= cutoff),
        delta,
      ),
    );
    for (const t of types) {
      compare(
        BigInt(r.totals[t]),
        sum(
          actual.filter((x) => x.type === t),
          (x) => BigInt(x.cents),
        ),
      );
      compare(
        BigInt(r.planned[t]),
        sum(
          planned.filter((x) => x.type === t),
          (x) => BigInt(x.cents),
        ),
      );
    }
    compare(r.rows.length, filtered.length);
    for (const status of ["previsto", "realizado"])
      compare(
        BigInt(r.filtered[status]),
        sum(
          filtered.filter((x) => x.status === status),
          delta,
        ),
      );
    for (const name of categories)
      compare(
        BigInt(r.totals.categories.get(name) ?? 0),
        sum(
          actual.filter((x) => x.type === "saida" && x.category === name),
          (x) => BigInt(x.cents),
        ),
      );
    for (const point of r.balances)
      compare(
        BigInt(point.balance),
        sum(
          realized.filter((x) => x.date <= point.date),
          delta,
        ),
      );
  }
  evidence.push({
    name: "Oráculo independente de relatório",
    seed,
    scenarios: 1000,
    assertions,
  });
});

test("CSV neutraliza fórmulas textuais e preserva sinal monetário", () => {
  const data = fixture();
  data.items[1].title = '  =1+1;"ação"\nlinha';
  const csv = api.reportCsv(api.buildFinancialReport(data, reportOptions));
  assert(csv.startsWith("\ufeffid;"));
  assert(csv.includes('"\'  =1+1;""ação""\nlinha"'));
  assert(csv.includes(";-175,29;"));
});

test("Volume sintético de 1.000 e 10.000 lançamentos", () => {
  for (const count of [1000, 10000]) {
    const data = fixture();
    data.items = Array.from({ length: count }, (_, i) => ({
      ...data.items[2],
      id: "volume-" + i,
    }));
    const started = performance.now();
    const report = api.buildFinancialReport(data, reportOptions);
    const csv = api.reportCsv(report);
    const elapsedMs = performance.now() - started;
    assert.equal(report.totals.saida, 17529 * count);
    assert.equal(report.rows.length, count);
    evidence.push({
      name: "Relatório e CSV de volume",
      count,
      elapsedMs,
      bytes: Buffer.byteLength(csv),
    });
  }
});
process.on("exit", () => {
  if (stats) fs.writeFileSync(stats, JSON.stringify(evidence, null, 2) + "\n");
});
