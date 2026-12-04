import assert from 'node:assert/strict';
import { financialHealth } from '../src/domain/health.mjs';

const today = '2026-12-04';
const item = (date, type, cents, extra = {}) => ({ date, type, cents, status: 'realizado', ...extra });
const items = [
  item('2026-09-01', 'entrada', 10000), item('2026-09-05', 'saida', 6000),
  item('2026-10-01', 'entrada', 10000),
  item('2026-11-01', 'entrada', 20000), item('2026-11-09', 'saida', 8000),
  item('2026-11-10', 'investimento', 5000),
  item('2026-11-11', 'entrada', 6000, { portfolioEventId: 'resgate-1' }),
  item('2026-11-12', 'saida', 1200, { status: 'previsto' }),
  item('2026-12-01', 'saida', 40000),
];
const positions = [
  { id: 'a', balance: 9000, goalKind: 'reserva' },
  { id: 'b', balance: 12000, goalKind: 'sonho' },
];
const checks = [];
function test(name, fn) { fn(); checks.push(name); }
const health = financialHealth(items, positions, today);
test('três meses fechados', () => assert.deepEqual(health.months, ['2026-11', '2026-10', '2026-09']));
test('média arredondada para cima', () => assert.equal(health.average, 4667));
test('reserva explícita', () => assert.equal(health.reserve, 9000));
test('recomendação sem arredondamento repetido', () => assert.equal(health.recommended, 28000));
test('lacuna', () => assert.equal(health.gap, 19000));
test('cobertura em décimos', () => assert.equal(health.coverageTenths, 19));
test('taxa de poupança sem resgates', () => assert.equal(health.savingsRateTenths, 650));
test('mês sem registros difere de mês com zero gastos', () => assert.deepEqual(financialHealth([items[2]], [], today).months, ['2026-10']));
test('ausência de histórico permanece indisponível', () => assert.equal(financialHealth([], positions, today).average, null));
test('sem renda e sem gastos não divide por zero', () => {
  const result = financialHealth([item('2026-11-01', 'saida', 100)], [], today);
  assert.equal(result.savingsRateTenths, null); assert.equal(result.coverageTenths, 0);
});
test('esquema não permite posição duplicada', () => assert.throws(() => financialHealth([], [positions[0], positions[0]], today)));
test('entrada inválida rejeitada sem alterar origem', () => {
  const original = JSON.stringify(items);
  assert.throws(() => financialHealth([...items, item('2026-11-01', 'saida', Infinity)], positions, today));
  assert.equal(JSON.stringify(items), original);
});
test('três meses não são confundidos com mês corrente', () => assert.equal(financialHealth(items, positions, today).months.includes('2026-12'), false));
test('meta configurável não altera a média', () => {
  const shorter = financialHealth(items, positions, today, 3);
  assert.equal(shorter.recommended, 14000); assert.equal(shorter.average, health.average);
});
test('alvo de doze meses', () => assert.equal(financialHealth(items, positions, today, 12).recommended, 56000));
test('mês anterior vira ano', () => assert.deepEqual(financialHealth([item('2025-12-31', 'saida', 1)], [], '2026-01-01').months, ['2025-12']));
test('reservas arquivadas ficam fora do patrimônio ativo', () => assert.equal(financialHealth(items, [{...positions[0], archived:true}], today).reserve, 0));
test('mudança da posição atualiza indicador sem alterar eventos', () => assert.equal(financialHealth(items, [{...positions[0], balance:10000}], today).gap, 18000));
test('poupança negativa é informada com sinal', () => assert.equal(financialHealth([item('2026-11-01','entrada',100),item('2026-11-02','saida',200)],[],today).savingsRateTenths,-1000));
test('sem renda no período evita divisão por zero', () => assert.equal(financialHealth([item('2026-11-01','saida',100)],[],today).savingsRateTenths,null));
test('aporte isolado não constitui mês de despesas zeradas', () => assert.equal(financialHealth([item('2026-11-01','investimento',100)],[],today).average,null));
test('configuração inválida rejeitada', () => assert.throws(() => financialHealth(items,positions,today,7)));
test('data civil inválida rejeitada', () => assert.throws(() => financialHealth(items,positions,'2026-02-29')));
console.log(JSON.stringify({ checks: checks.length, status: 'ok', scope: 'domínio ES, sem navegador' }));
