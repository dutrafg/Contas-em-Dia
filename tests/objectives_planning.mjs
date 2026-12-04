// Regressões determinísticas do planejamento: centavos e calendário, sem alterar dados.
import assert from 'node:assert/strict';
import { planObjective, simulateObjective, summarizeObjectives } from '../src/domain/objectives.mjs';

const cases = [
  [0, 10001, '2027-02-28', '2026-12-31', { months: 3, monthly: 3334, status: 'planejado' }],
  [0, 10001, '2026-12-31', '2026-12-31', { months: 1, monthly: 10001, status: 'planejado' }],
  [0, 10001, '2028-02-29', '2028-01-31', { months: 2, monthly: 5001, status: 'planejado' }],
  [0, 10001, '', '2026-12-31', { months: null, monthly: null, status: 'sem_prazo' }],
  [0, 10001, '2026-12-30', '2026-12-31', { months: 0, monthly: null, status: 'vencido' }],
  [10001, 10001, '2026-12-30', '2026-12-31', { months: 0, monthly: 0, status: 'concluido' }],
];
for (const [saved, target, deadline, today, expected] of cases)
  assert.deepEqual(planObjective(saved, target, deadline, today), expected);
const positions = [{ id: 'a', name: 'A', balance: 1, target: 3, goalDeadline: '2026-12-31' }];
assert.equal(summarizeObjectives(positions, '2026-12-01')[0].records[0].plan.monthly, 2);
assert.equal(JSON.stringify(positions), JSON.stringify([{ id: 'a', name: 'A', balance: 1, target: 3, goalDeadline: '2026-12-31' }]));
assert.throws(() => planObjective(Number.MAX_SAFE_INTEGER + 1, 1, '', '2026-12-01'));
for (const date of ['2026-02-29', '2026-13-01', '2026-00-01', '2026-04-31'])
  assert.throws(() => planObjective(0, 10, date, '2026-12-01'));
assert.deepEqual(simulateObjective(100, 1000, 300, '2027-02-28', '2026-12-31'),
  { projectedMonth: '2027-02', atDeadline: 1000, reachesDeadline: true, deadlinePassed: false });
assert.deepEqual(simulateObjective(100, 1000, 0, '2027-02-28', '2026-12-31'),
  { projectedMonth: null, atDeadline: 100, reachesDeadline: false, deadlinePassed: false });
assert.deepEqual(simulateObjective(100, 1000, 300, '', '2026-12-31'),
  { projectedMonth: '2027-02', atDeadline: null, reachesDeadline: null, deadlinePassed: false });
assert.deepEqual(simulateObjective(100, 1000, 300, '2026-11-30', '2026-12-31'),
  { projectedMonth: '2027-02', atDeadline: null, reachesDeadline: false, deadlinePassed: true });
assert.throws(() => simulateObjective(0, 1000, -1, '', '2026-12-31'));
assert.throws(() => simulateObjective(0, 1000, 0.5, '', '2026-12-31'));
assert.throws(() => simulateObjective(0, 100, Number.MAX_SAFE_INTEGER, '9999-12-31', '2026-12-31'));
console.log(JSON.stringify({ checks: cases.length + 14, status: 'ok', scope: 'domínio ES, sem navegador' }));
