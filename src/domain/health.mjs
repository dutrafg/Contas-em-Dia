// Indicadores informativos usam somente eventos realizados em meses civis fechados.
// O saldo da reserva vem da carteira conciliada, sem criar outro valor armazenado.
export function financialHealth(items, positions, today, coverageMonths = 6) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || ![3, 6, 9, 12].includes(coverageMonths) ||
      !Array.isArray(items) || !Array.isArray(positions)) throw Error('Parâmetros de saúde financeira inválidos.');
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  const day = Number(today.slice(8, 10));
  if (year < 100 || month < 1 || month > 12 || day < 1 ||
      day > new Date(Date.UTC(year, month, 0)).getUTCDate())
    throw Error('Data de referência inválida.');
  const months = [];
  for (let offset = 1; offset <= 3; offset++) {
    const index = year * 12 + month - 1 - offset;
    if (index < 100 * 12) break;
    months.push(`${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`);
  }
  const observed = new Map(months.map(key => [key, { month: key, income: 0, expenses: 0, entries: 0 }]));
  for (const item of items) {
    if (!item || !Number.isSafeInteger(item.cents) || item.cents <= 0) throw Error('Valor financeiro inválido.');
    if (item.status !== 'realizado') continue;
    const monthData = observed.get(String(item.date).slice(0, 7));
    if (!monthData) continue;
    // Transferências para o caixa não são renda; aportes não são despesas.
    if (item.type === 'entrada' && !item.portfolioEventId) {
      monthData.income += item.cents; monthData.entries++;
    } else if (item.type === 'saida') {
      monthData.expenses += item.cents; monthData.entries++;
    }
    if (!Number.isSafeInteger(monthData.income) || !Number.isSafeInteger(monthData.expenses))
      throw Error('Subtotal financeiro excede o limite seguro.');
  }
  const covered = [...observed.values()].filter(row => row.entries);
  const income = covered.reduce((sum, row) => sum + row.income, 0);
  const expenses = covered.reduce((sum, row) => sum + row.expenses, 0);
  if (![income, expenses].every(Number.isSafeInteger)) throw Error('Total financeiro excede o limite seguro.');
  let reserve = 0;
  const ids = new Set();
  for (const position of positions) {
    if (!position || ids.has(position.id) || !Number.isSafeInteger(position.balance) || position.balance < 0)
      throw Error('Reserva inválida ou posição duplicada.');
    ids.add(position.id);
    if (position.goalKind === 'reserva' && !position.archived) reserve += position.balance;
    if (!Number.isSafeInteger(reserve)) throw Error('Reserva excede o limite seguro.');
  }
  const count = covered.length;
  const average = count ? Number((BigInt(expenses) + BigInt(count) - 1n) / BigInt(count)) : null;
  const recommended = count ? Number((BigInt(expenses) * BigInt(coverageMonths) + BigInt(count) - 1n) / BigInt(count)) : null;
  const gap = recommended === null ? null : Math.max(0, recommended - reserve);
  // Décimos de mês e de ponto percentual são só indicadores; não alteram o livro.
  const coverageTenths = expenses > 0 ? Number(BigInt(reserve) * BigInt(count) * 10n / BigInt(expenses)) : null;
  const savingsRateTenths = income > 0 ? Number(BigInt(income - expenses) * 1000n / BigInt(income)) : null;
  if (![recommended, coverageTenths, savingsRateTenths].every(value => value === null || Number.isSafeInteger(value)))
    throw Error('Indicador excede o limite seguro.');
  return { months: covered.map(row => row.month), average, reserve, recommended, gap,
    coverageMonths, coverageTenths, savingsRateTenths };
}
