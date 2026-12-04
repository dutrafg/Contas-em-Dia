// Objetivos são uma projeção da carteira, nunca um segundo saldo financeiro.
// Campos opcionais preservam o formato de backups anteriores à RC41.
export const OBJECTIVE_TYPES = Object.freeze(['meta', 'reserva', 'sonho']);
export function objectiveProgress(balance, target) {
  if (!Number.isSafeInteger(balance) || balance < 0 || !Number.isSafeInteger(target) || target < 0) throw Error('Valor de objetivo inválido.');
  return { saved: balance, target, remaining: Math.max(0, target - balance),
    percent: target ? (BigInt(balance) * 100n / BigInt(target)).toString() : '0',
    complete: target > 0 && balance >= target };
}
export function objectiveKind(position) {
  // O legado não classifica automaticamente nomes como reserva: evita inferência errada.
  return position.goalKind ?? 'meta';
}
// Conta oportunidades mensais incluindo o mês corrente somente até o dia do prazo.
function objectiveDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 100 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}
export function planObjective(balance, target, deadline, today) {
  const progress = objectiveProgress(balance, target);
  if (!objectiveDate(today) || (deadline && !objectiveDate(deadline))) throw Error('Data de planejamento inválida.');
  if (progress.complete) return { months: 0, monthly: 0, status: 'concluido' };
  if (!deadline) return { months: null, monthly: null, status: 'sem_prazo' };
  if (deadline < today) return { months: 0, monthly: null, status: 'vencido' };
  const [year, month] = today.split('-').map(Number);
  const [endYear, endMonth] = deadline.split('-').map(Number);
  const months = (endYear - year) * 12 + endMonth - month + 1;
  const monthly = Number((BigInt(progress.remaining) + BigInt(months) - 1n) / BigInt(months));
  return { months, monthly, status: 'planejado' };
}
// Simula um aporte no mês atual e nos meses seguintes; não cria eventos financeiros.
export function simulateObjective(balance, target, monthly, deadline, today) {
  const plan = planObjective(balance, target, deadline, today);
  if (!Number.isSafeInteger(monthly) || monthly < 0) throw Error('Aporte simulado inválido.');
  if (plan.status === 'concluido') return { projectedMonth: today.slice(0, 7), atDeadline: balance, reachesDeadline: true, deadlinePassed: false };
  // O valor necessário é sempre a diferença exata; o plano mensal arredondado pode excedê-la.
  const needed = target - balance;
  const opportunities = monthly ? Number((BigInt(needed) + BigInt(monthly) - 1n) / BigInt(monthly)) : null;
  const startMonth = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const finish = opportunities === null ? null : startMonth + opportunities - 1;
  const projectedMonth = finish === null || Math.floor(finish / 12) > 9999 ? null :
    `${String(Math.floor(finish / 12)).padStart(4, '0')}-${String(finish % 12 + 1).padStart(2, '0')}`;
  const projected = plan.months === null || plan.status === 'vencido' ? null :
    BigInt(balance) + BigInt(monthly) * BigInt(plan.months);
  if (projected !== null && projected > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Projeção excede o limite seguro.');
  const atDeadline = projected === null ? null : Number(projected);
  return { projectedMonth, atDeadline, reachesDeadline: plan.status === 'vencido' ? false : atDeadline === null ? null : atDeadline >= target, deadlinePassed: plan.status === 'vencido' };
}
export function summarizeObjectives(positions, today) {
  const groups = OBJECTIVE_TYPES.map(kind => ({kind, saved: 0, target: 0, remaining: 0, completed: 0, records: []}));
  const seen = new Set();
  for (const p of positions) {
    if (p.archived || !p.target) continue;
    if (seen.has(p.id)) throw Error('Posição duplicada no objetivo.');
    seen.add(p.id);
    const group = groups.find(g => g.kind === objectiveKind(p));
    if (!group) throw Error('Tipo de objetivo inválido.');
    const progress = objectiveProgress(p.balance, p.target);
    const record = {id:p.id, name:p.goal || p.name, kind:group.kind, deadline:p.goalDeadline || '', ...progress,
      plan:planObjective(p.balance,p.target,p.goalDeadline || '',today),
      overdue:!!p.goalDeadline && p.goalDeadline < today && !progress.complete};
    group.records.push(record);
    group.saved += progress.saved;
    group.target += progress.target;
    group.remaining += progress.remaining; // excedente de uma meta não cobre outra.
    group.completed += Number(progress.complete);
    if (![group.saved,group.target,group.remaining].every(Number.isSafeInteger)) throw Error('Subtotal de objetivos excede o limite seguro.');
  }
  return groups;
}
