const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("./load.cjs");

const candidate = path.join(
  __dirname,
  "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html",
);
const builds = [
  ["rc11", process.env.CED_BENCHMARK_RC11],
  ["rc15", candidate],
].filter(([, file]) => file);
const results = [];
for (const [version, file] of builds) {
  const api = load(file, "buildFinancialReport");
  for (const size of [1000, 10000, 100000]) {
    const data = {
      revision: 1,
      categories: ["Mercado"],
      items: Array.from({ length: size }, (_, i) => ({
        id: "m" + i,
        title: "Despesa sintética",
        date: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}`,
        type: "saida",
        status: "realizado",
        category: "Mercado",
        cents: 29,
      })),
    };
    const args = {
      first: "2026-12-01",
      last: "2026-12-31",
      cutoff: "2026-12-31",
    };
    const time = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      const snapshot = api.buildFinancialReport(data, args);
      assert.equal(snapshot.totals.closing, -29 * size);
      if (i > 0) time.push(performance.now() - start);
    }
    time.sort((a, b) => a - b);
    results.push({
      version,
      size,
      measurements: time.length,
      medianMs: (time[9] + time[10]) / 2,
      p95Ms: time[18],
    });
  }
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      phase: "modelo de relatório em VM; uma amostra de aquecimento descartada",
      results,
    },
    null,
    2,
  ),
);
