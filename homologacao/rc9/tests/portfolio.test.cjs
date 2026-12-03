const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const api = require("./load.cjs")(
  path.join(__dirname, "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html"),
);
const date = "2026-12-03";
function start() {
  const ledger = api.initial();
  ledger.items.push({
    id: "caixa",
    title: "Saldo inicial",
    type: "entrada",
    status: "realizado",
    cents: 300000,
    date,
    category: "Outros",
  });
  api.savePortfolioAccount(ledger, {
    name: "CDB 100% CDI",
    goal: "Reserva",
    target: "500",
  });
  return ledger;
}
const decimal = (cents) => (cents / 100).toFixed(2);
const move = (ledger, type, cents) =>
  api.changePortfolioEvent(ledger, {
    accountId: ledger.portfolio.accounts[0].id,
    type,
    date,
    amount: decimal(cents),
  });

test("Patrimônio e caixa conciliam aporte, resgate, rendimento e meta", () => {
  const ledger = start();
  move(ledger, "abertura", 100000);
  move(ledger, "aporte", 30000);
  move(ledger, "rendimento", 1000);
  move(ledger, "resgate", 10000);
  const data = api.validate(ledger);
  assert.equal(data.items.length, 3);
  const p = api.portfolioPosition(data, date)[0];
  assert.equal(p.balance, 121000);
  assert.equal(p.target, 50000);
  const r = api.buildFinancialReport(data, {
    first: "2026-12-01",
    last: "2026-12-31",
    cutoff: date,
  });
  assert.equal(r.totals.entrada, 300000);
  assert.equal(r.totals.investimento, 30000);
  assert.equal(r.totals.resgate, 10000);
  assert.equal(r.totals.closing, 280000);
  assert.equal(r.totals.closing + p.balance, 401000);
  assert(api.reportCsv(r).includes('"resgate"'));
  const orphan = structuredClone(data);
  orphan.items.pop();
  assert.throws(() => api.validate(orphan), /Transferência/);
  const overdraft = structuredClone(data);
  move(overdraft, "resgate", 121001);
  assert.throws(() => api.validate(overdraft), /ultrapassa/);
  const incompatible = structuredClone(data);
  api.changePortfolioEvent(incompatible, {
    id: incompatible.portfolio.events[0].id,
    remove: true,
  });
  assert.equal(
    api.portfolioPosition(api.validate(incompatible), date)[0].balance,
    21000,
  );
  assert.equal(api.balanceCents(incompatible), 280000);
});

test("Oráculo independente de 6.000 sequências patrimoniais", () => {
  const seed = 317013;
  let state = seed,
    comparisons = 0;
  const next = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
  for (let i = 0; i < 6000; i++) {
    const data = start();
    const open = 1 + next(200000),
      add = 1 + next(200000),
      yieldCents = 1 + next(13000);
    const withdrawal = 1 + next(open + add + yieldCents);
    move(data, "abertura", open);
    move(data, "aporte", add);
    move(data, "rendimento", yieldCents);
    move(data, "resgate", withdrawal);
    const normalized = api.validate(data);
    const position = api.portfolioPosition(normalized, date)[0].balance;
    const cash = api.balanceCents(normalized);
    assert.equal(
      BigInt(position),
      BigInt(open) + BigInt(add) + BigInt(yieldCents) - BigInt(withdrawal),
    );
    comparisons++;
    assert.equal(BigInt(cash), 300000n - BigInt(add) + BigInt(withdrawal));
    comparisons++;
    assert.equal(
      BigInt(cash) + BigInt(position),
      300000n + BigInt(open) + BigInt(yieldCents),
    );
    comparisons++;
  }
  if (process.env.CED_PORTFOLIO_EVIDENCE)
    fs.writeFileSync(
      process.env.CED_PORTFOLIO_EVIDENCE,
      JSON.stringify({ seed, sequences: 6000, comparisons }) + "\n",
    );
});
