// Os eventos patrimoniais e seus lançamentos de caixa pertencem à mesma revisão.
const PORTFOLIO_TYPES = new Set([
  "abertura",
  "aporte",
  "rendimento",
  "resgate",
]);
const portfolioIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

// Valida o grafo patrimonial e reconcilia as duas pontas das transferências.
function validatePortfolio(data) {
  const tagged = new Map();
  for (const item of data.items) {
    if (item.portfolioEventId === undefined) continue;
    if (tagged.has(item.portfolioEventId))
      throw Error("Transferência em duplicidade.");
    tagged.set(item.portfolioEventId, item);
  }
  const book = data.portfolio;
  if (book === undefined && !tagged.size) return;
  if (
    !isObject(book) ||
    book.version !== 1 ||
    !Array.isArray(book.accounts) ||
    !Array.isArray(book.events) ||
    book.accounts.length > 500 ||
    book.events.length > 10000
  )
    throw Error("Livro de investimentos inválido.");
  const accounts = new Set();
  for (const account of book.accounts) {
    if (
      !isObject(account) ||
      typeof account.id !== "string" ||
      !portfolioIdPattern.test(account.id) ||
      accounts.has(account.id) ||
      typeof account.name !== "string" ||
      !account.name.trim() ||
      account.name.length > 70 ||
      typeof account.goal !== "string" ||
      account.goal.length > 70 ||
      !Number.isSafeInteger(account.target) ||
      account.target < 0 ||
      account.target > MAX_ITEM_CENTS
    )
      throw Error("Posição ou meta inválida.");
    accounts.add(account.id);
  }
  const seen = new Set();
  let gross = 0;
  for (const event of book.events) {
    if (
      !isObject(event) ||
      typeof event.id !== "string" ||
      !portfolioIdPattern.test(event.id) ||
      seen.has(event.id) ||
      !accounts.has(event.accountId) ||
      !PORTFOLIO_TYPES.has(event.type) ||
      !isISODate(event.date) ||
      !Number.isSafeInteger(event.cents) ||
      event.cents <= 0 ||
      event.cents > MAX_ITEM_CENTS
    )
      throw Error("Movimento patrimonial inválido.");
    seen.add(event.id);
    gross += event.cents;
    if (gross > MAX_GROSS_CENTS)
      throw Error("Limite financeiro da carteira excedido.");
    const cash = tagged.get(event.id);
    if (event.type === "aporte" || event.type === "resgate") {
      if (
        !cash ||
        cash.id !== "carteira-" + event.id ||
        cash.type !== (event.type === "aporte" ? "investimento" : "entrada") ||
        cash.date !== event.date ||
        cash.cents !== event.cents ||
        cash.status !== "realizado" ||
        cash.installment !== undefined ||
        cash.recurringId !== undefined
      )
        throw Error("Transferência entre caixa e investimento inconsistente.");
      tagged.delete(event.id);
    }
  }
  if (tagged.size) throw Error("Transferência sem movimento patrimonial.");
  // Confere todos os saldos intermediários, inclusive quando se edita um evento antigo.
  portfolioPosition(data, "9999-12-31");
}

// Consolida posição sem contar metas ou aportes históricos não vinculados novamente.
function portfolioPosition(data, cutoff) {
  const book = data.portfolio ?? { accounts: [], events: [] };
  const positions = new Map(
    book.accounts.map((account) => [
      account.id,
      {
        ...account,
        balance: 0,
        opening: 0,
        contributions: 0,
        yields: 0,
        withdrawals: 0,
      },
    ]),
  );
  const ordered = book.events
    .filter((e) => e.date <= cutoff)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const e of ordered) {
    const account = positions.get(e.accountId);
    if (e.type === "abertura") account.opening += e.cents;
    if (e.type === "aporte") account.contributions += e.cents;
    if (e.type === "rendimento") account.yields += e.cents;
    if (e.type === "resgate") account.withdrawals += e.cents;
    account.balance += e.type === "resgate" ? -e.cents : e.cents;
    if (account.balance < 0)
      throw Error("O resgate ultrapassa a posição disponível na data.");
  }
  return [...positions.values()];
}

// Cria ou edita a conta e sua meta. Metas são referências e não movimentam dinheiro.
function savePortfolioAccount(data, values) {
  data.portfolio ??= { version: 1, accounts: [], events: [] };
  const id = values.id || newId();
  const account = {
    id,
    name: String(values.name || "").trim(),
    goal: String(values.goal || "").trim(),
    target: values.target ? decimalCents(values.target, true) : 0,
  };
  const index = data.portfolio.accounts.findIndex((x) => x.id === id);
  if (index === -1) data.portfolio.accounts.push(account);
  else data.portfolio.accounts[index] = account;
}

// Atualiza a transferência de forma conjunta. A validação global decide se pode persistir.
function changePortfolioEvent(data, options) {
  if (!data.portfolio)
    throw Error("Crie um investimento antes de registrar eventos.");
  const id = options.id || newId();
  const index = data.portfolio.events.findIndex((e) => e.id === id);
  if (options.id && index < 0) throw Error("Movimento não encontrado.");
  const linked = data.items.findIndex((item) => item.portfolioEventId === id);
  if (options.remove) {
    data.portfolio.events.splice(index, 1);
    if (linked !== -1) data.items.splice(linked, 1);
    return;
  }
  const account = data.portfolio.accounts.find(
    (x) => x.id === options.accountId,
  );
  if (!account) throw Error("Investimento não encontrado.");
  const event = {
    id,
    accountId: account.id,
    type: options.type,
    date: options.date,
    cents: decimalCents(options.amount),
  };
  if (index === -1) data.portfolio.events.push(event);
  else data.portfolio.events[index] = event;
  if (event.type === "aporte" || event.type === "resgate") {
    const category = data.categories.includes("Investimentos")
      ? "Investimentos"
      : "Outros";
    const cash = {
      id: "carteira-" + id,
      portfolioEventId: id,
      date: event.date,
      cents: event.cents,
      type: event.type === "aporte" ? "investimento" : "entrada",
      category,
      status: "realizado",
      title:
        (event.type === "aporte" ? "Aporte · " : "Resgate · ") + account.name,
    };
    if (linked === -1) data.items.push(cash);
    else data.items[linked] = cash;
  } else if (linked !== -1) data.items.splice(linked, 1);
}
