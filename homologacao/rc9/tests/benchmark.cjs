// Mede somente a consolidação no Node VM com registros sintéticos.
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const load = require("./load.cjs");
const current = path.join(
  __dirname,
  "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html",
);
const targets = [process.env.CED_BASELINE, current].filter(Boolean);
const measurements = [];
for (const target of targets) {
  const api = load(target);
  for (const records of [10000, 100000]) {
    const items = Array.from({ length: records }, (_, i) => ({
      cents: i + 1,
      type: i % 2 ? "saida" : "entrada",
      date: "2026-12-01",
      status: "realizado",
      category: "Mercado",
    }));
    const measure = () =>
      api.financialSnapshot({ items }, "2026-12-03", "2026-12", "2026-12-31");
    for (let i = 0; i < 5; i++) measure();
    const samples = Array.from({ length: 25 }, () => {
      const start = performance.now();
      const result = measure();
      const time = performance.now() - start;
      assert.equal(result.available, -records / 2);
      return time;
    }).sort((a, b) => a - b);
    measurements.push({
      html: path.basename(target),
      records,
      samples: samples.length,
      p50Ms: samples[12],
      p95Ms: samples[23],
      availableCents: -records / 2,
    });
  }
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      cpu: os.cpus()[0]?.model,
      measurements,
    },
    null,
    2,
  ),
);
