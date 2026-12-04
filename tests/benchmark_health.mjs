// Medição isolada do custo adicional no Resumo, sem alegar ganho sobre a RC40.
import { performance } from 'node:perf_hooks';
import { financialHealth } from '../src/domain/health.mjs';

const entries = Array.from({ length: 100_000 }, (_, index) => ({
  date: `2026-${String(9 + index % 3).padStart(2, '0')}-10`,
  status: 'realizado', type: index % 4 === 0 ? 'entrada' : 'saida', cents: 175,
}));
const values = [];
for (let iteration = 0; iteration < 9; iteration++) {
  const start = performance.now();
  const result = financialHealth(entries, [{ id:'reserva', goalKind:'reserva', balance:10_000 }], '2026-12-04');
  values.push(performance.now() - start);
  if (result.months.length !== 3) throw Error('Benchmark inválido.');
}
const sorted = values.slice(2).sort((a, b) => a-b);
console.log(JSON.stringify({ items: entries.length, runs: 7, warmup: 2,
  medianMs: sorted[3], p95Ms: sorted[6], heapUsedMiB: process.memoryUsage().heapUsed / 2**20,
  environment: `${process.platform} Node ${process.version}` }, null, 2));
