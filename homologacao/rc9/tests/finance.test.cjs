const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const load = require("./load.cjs");

const html =
  process.env.CED_MUTATION_HTML ||
  process.env.CED_BASELINE ||
  path.join(__dirname, "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html");
const api = load(html);
const baseline = !!process.env.CED_BASELINE;
const audits = [];
const report = {
  html: path.basename(html),
  node: process.version,
  cases: [],
  audits,
};
const row = (
  cents,
  type = "entrada",
  status = "realizado",
  date = "2026-12-01",
  category = "Mercado",
) => ({ cents, type, status, date, category });
const snapshot = (
  items,
  date = "2026-12-03",
  month = "2026-12",
  forecast = "2026-12-31",
) => api.financialSnapshot({ items }, date, month, forecast);

function check(name, assertions, run) {
  test(name, async () => {
    const start = performance.now();
    const entry = { name, assertions };
    report.cases.push(entry);
    try {
      entry.observed = await run();
      entry.status = "aprovado";
    } catch (error) {
      entry.status = "falhou";
      entry.observed = error.message;
      throw error;
    } finally {
      entry.durationMs = performance.now() - start;
    }
  });
}

check(
  "Diagnóstico RC8 reproduzido e regressões RC10",
  "319 ou 326 OK, 5 informativos, zero falhas; auditoria assíncrona sem falhas",
  async () => {
    const sync = api.auditSync(api.validate(api.initial()));
    const asyncChecks = await api.auditAsync(api.validate(api.initial()));
    audits.push(
      { name: "auditSync", checks: sync },
      { name: "auditAsync", checks: asyncChecks },
    );
    assert.equal(
      sync.filter((x) => x.status === "ok").length,
      baseline ? 319 : 326,
    );
    assert.equal(sync.filter((x) => x.status === "info").length, 5);
    assert.equal(asyncChecks.filter((x) => x.status === "fail").length, 0);
    assert.equal(
      asyncChecks.filter((x) => x.status === "ok").length,
      baseline ? 329 : 336,
    );
    return { sync: sync.length, async: asyncChecks.length };
  },
);

check(
  "Oráculo independente BigInt",
  "1000 cenários, 13.000 igualdades exatas",
  () => {
    let seed = 0xced0926;
    const random = (n) =>
      ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
    const dates = [
      "2024-02-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-03",
      "2026-12-04",
      "2026-12-31",
      "2027-01-01",
    ];
    const categories = ["Mercado", "Cartão", "Outros"];
    let comparisons = 0;
    for (let id = 0; id < 1000; id++) {
      const date = dates[random(dates.length)];
      const forecast = dates[random(dates.length)];
      const month = dates[random(dates.length)].slice(0, 7);
      const end = month + "-31";
      const items = Array.from({ length: random(95) }, () =>
        row(
          random(2) ? random(100000) + 1 : random(1e7) * 10000 + 1,
          ["entrada", "saida", "investimento"][random(3)],
          random(3) ? "realizado" : "previsto",
          dates[random(dates.length)],
          categories[random(3)],
        ),
      );
      const d = { items };
      const s = snapshot(items, date, month, forecast);
      const ledger = items.filter((i) => i.status === "realizado");
      const period = ledger.filter(
        (i) => i.date >= month + "-01" && i.date <= end,
      );
      const total = (rows, fn) =>
        rows.reduce((acc, i) => acc + BigInt(fn(i)), 0n);
      const cash = (rows) =>
        total(rows, (i) => (i.type === "entrada" ? i.cents : -i.cents));
      const amounts = (rows, type) =>
        total(
          rows.filter((i) => i.type === type),
          (i) => i.cents,
        );
      const expenses = (cat) =>
        amounts(
          period.filter((i) => i.category === cat),
          "saida",
        );
      const available = cash(ledger.filter((i) => i.date <= date));
      const projected = cash(items.filter((i) => i.date <= forecast));
      const comparisonsForCase = [
        [s.available, available],
        [s.projected, projected],
        [s.opening, cash(ledger.filter((i) => i.date < month + "-01"))],
        [s.closing, cash(ledger.filter((i) => i.date <= end))],
        ...["entrada", "saida", "investimento"].map((t) => [
          s[t],
          amounts(period, t),
        ]),
        [api.balanceCents(d), cash(ledger)],
        [api.availableTodayCents(d, date), available],
        [api.projectedBalanceCents(d, forecast), projected],
        [api.usedCents(d, "Mercado", month), expenses("Mercado")],
        [
          api.sumCents(d, "entrada", month),
          amounts(
            items.filter((i) => i.date.slice(0, 7) === month),
            "entrada",
          ),
        ],
        [
          api.monthlyExpenseIndex(d, month).get("Cartão") ?? 0,
          expenses("Cartão"),
        ],
      ];
      for (const [actual, expected] of comparisonsForCase) {
        assert.equal(
          BigInt(actual),
          expected,
          `cenário ${id}, par ${comparisons % 13}`,
        );
        comparisons++;
      }
    }
    return { seed: "0xced0926", scenarios: 1000, comparisons };
  },
);

check(
  "Conciliação do exemplo do roteiro",
  "50.000 + 300.000 - 17.529 - 45.080 - 30.000 = 257.391 centavos",
  () => {
    const summary = snapshot([
      row(50000, "entrada", "realizado", "2026-11-30"),
      row(300000),
      row(17529, "saida"),
      row(45080, "saida"),
      row(30000, "investimento"),
    ]);
    assert.equal(summary.available, 257391);
    assert.equal(summary.closing, 257391);
    assert.equal(summary.projected, 257391);
    assert.equal(summary.categories.get("Mercado"), 62609);
    return {
      closing: summary.closing,
      expenses: summary.categories.get("Mercado"),
    };
  },
);

check(
  "Formatação PT-BR exata",
  "máximo seguro ,91; -1 centavo com sinal; entradas inválidas indicadas",
  () => {
    const maximum = api.formatCents(Number.MAX_SAFE_INTEGER);
    assert.equal(
      maximum,
      "R$\u00a090.071.992.547.409," + (baseline ? "90" : "91"),
    );
    assert.equal(api.formatCents(-1), "-R$\u00a00,01");
    assert.equal(api.formatCents(-100), "-R$\u00a01,00");
    for (const value of [
      NaN,
      Infinity,
      -Infinity,
      1.25,
      Number.MAX_SAFE_INTEGER + 1,
      "10",
      null,
    ]) {
      assert.equal(api.formatCents(value), "Valor inválido");
    }
    return {
      maximum,
      negativeCent: api.formatCents(-1),
      statusDefect: baseline ? "reproduzido" : "corrigido",
    };
  },
);

check(
  "Cancelamento de centavos fracionários",
  "RC8 devolve 3; RC10 rejeita os lançamentos",
  () => {
    if (baseline) {
      const observed = snapshot([row(1.25), row(1.75)]).available;
      assert.equal(observed, 3);
      return { observed, statusDefect: "reproduzido" };
    }
    const bad = [row(1.25), row(1.75)];
    for (const compute of [
      () => snapshot(bad),
      () => api.balanceCents({ items: bad }),
      () => api.sumCents({ items: bad }, "entrada", "2026-12"),
      () => api.usedCents({ items: bad }, "Mercado", "2026-12"),
      () => api.availableTodayCents({ items: bad }, "2026-12-03"),
      () => api.projectedBalanceCents({ items: bad }, "2026-12-31"),
    ]) {
      assert.throws(compute, /Lançamento inválido/);
    }
    for (const invalid of [
      null,
      row(NaN),
      row(Infinity),
      row(-1),
      row(0),
      row(99999999901),
      row(1, "transferencia"),
      row(1, "entrada", "desconhecido"),
      row(1, "entrada", "realizado", "2026-02-29"),
      { ...row(1), date: undefined },
    ]) {
      assert.throws(() => snapshot([invalid]), /Lançamento inválido/);
    }
    return { rejectedPaths: 6, invalidItemVariants: 10 };
  },
);

if (!baseline) {
  check(
    "Limite bruto e cancelamento exato",
    "teto legado aceito, +1 rejeitado, cancelamento mantém 1 centavo",
    () => {
      const items = Array.from({ length: 10000 }, () => row(99_999_999_900));
      items.push(row(1_000_000));
      assert.equal(snapshot(items).available, 1e15);
      assert.throws(() => snapshot([...items, row(1)]), /Total bruto acima/);
      assert.equal(
        snapshot([row(99_999_999_900), row(1), row(99_999_999_900, "saida")])
          .closing,
        1,
      );
      return { grossLimit: 1e15, cancellation: 1 };
    },
  );
  check(
    "Datas e entrada decimal",
    "limites e calendário validados, sem arredondamento silencioso",
    () => {
      for (const date of [
        "0100-01-01",
        "2000-02-29",
        "2024-02-29",
        "9999-12-31",
      ])
        assert(api.isISODate(date));
      for (const date of [
        "0099-12-31",
        "1900-02-29",
        "2026-02-29",
        "2026-13-01",
        "2026-04-31",
      ])
        assert(!api.isISODate(date));
      assert.equal(api.localISODate(new Date(2027, 0, 1, 0, 1)), "2027-01-01");
      assert.equal(
        api.localISODate(new Date(2026, 11, 31, 23, 59)),
        "2026-12-31",
      );
      assert.throws(
        () => snapshot([], "2026-12-03", "2026-12", "2026-02-29"),
        /Período/,
      );
      assert.throws(() => snapshot([], "2026-02-29"), /Período/);
      assert.throws(() => snapshot([], "2026-12-03", "2026-13"), /Período/);
      assert.throws(
        () => api.monthlyExpenseIndex({ items: [] }, "2026-13"),
        /Período/,
      );
      assert.throws(
        () => api.sumCents({ items: [] }, "transferencia", "2026-12"),
        /Filtro/,
      );
      assert.throws(
        () => api.sumCents({ items: [] }, "entrada", "2026-13"),
        /Filtro/,
      );
      assert.equal(api.decimalCents("0.01"), 1);
      assert.equal(api.decimalCents("999999999"), 99999999900);
      assert.equal(api.decimalCents("0", true), 0);
      for (const val of ["0", "0.001", "1,25", "-0.01", "1e3", "999999999.01"])
        assert.throws(() => api.decimalCents(val));
      return { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    },
  );
}

process.on("exit", () => {
  if (process.env.CED_EVIDENCE)
    fs.writeFileSync(
      process.env.CED_EVIDENCE,
      JSON.stringify(report, null, 2) + "\n",
    );
});

if (!baseline) {
  check(
    "Adaptadores de reais preservam semântica",
    "Exibe R$ 0,29 de gasto, R$ 0,01 por item e previsão de -R$ 0,30",
    () => {
      const items = [row(29, "saida"), row(1, "saida", "previsto")];
      assert.equal(api.realized({ items }).length, 1);
      assert.equal(api.sum({ items }, "saida", "2026-12"), 0.3);
      assert.equal(api.value(items[1]), 0.01);
      assert.equal(api.used({ items }, "Mercado", "2026-12"), 0.29);
      assert.equal(api.projectedBalance({ items }, "2026-12-03"), -0.3);
      return { usedReais: 0.29, projectedReais: -0.3 };
    },
  );
}
