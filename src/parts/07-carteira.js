// Os eventos patrimoniais e seus lançamentos de caixa pertencem à mesma revisão.
const PORTFOLIO_TYPES = new Set([
  "abertura",
  "aporte",
  "rendimento",
  "resgate",
  "transferencia",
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
  const archived = new Set();
  const today = localISODate();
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
      account.target > MAX_ITEM_CENTS ||
      (account.goalKind !== undefined && !OBJECTIVE_TYPES.includes(account.goalKind)) ||
      (account.goalDeadline !== undefined && !isISODate(account.goalDeadline)) ||
      (!account.target && (account.goalKind !== undefined || account.goalDeadline !== undefined)) ||
      (account.archived !== undefined && typeof account.archived !== "boolean")
    )
      throw Error("Posição ou meta inválida.");
    accounts.add(account.id);
    if (account.archived) archived.add(account.id);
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
    // Transferência interna tem duas pontas no patrimônio e nenhuma no caixa.
    if (event.type === "transferencia") {
      if (!accounts.has(event.destinationId) || event.destinationId === event.accountId)
        throw Error("Destino da transferência inválido.");
    } else if (event.destinationId !== undefined) throw Error("Destino incompatível com o movimento.");
    // Uma posição arquivada não pode carregar obrigações futuras, mesmo que se anulem.
    if (event.date > today && (archived.has(event.accountId) || archived.has(event.destinationId)))
      throw Error("Investimento arquivado possui movimento futuro.");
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
  const finalPositions = portfolioPosition(data, "9999-12-31");
  if (finalPositions.some((p) => p.archived && p.balance !== 0))
    throw Error("Investimento arquivado deve ter posição zerada.");
}

// Percentual exato mesmo quando posição / meta não é representável em ponto flutuante.
function goalPercent(balance, target) {
  return objectiveProgress(balance, target).percent;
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
        transfersIn: 0,
        transfersOut: 0,
      },
    ]),
  );
  const ordered = book.events
    .filter((e) => e.date <= cutoff)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  let date = null;
  const touched = new Set();
  const closeDay = () => {
    for (const account of touched)
      if (account.balance < 0)
        throw Error("O resgate ultrapassa a posição disponível na data.");
    touched.clear();
  };
  for (const e of ordered) {
    if (date !== e.date) { closeDay(); date = e.date; }
    const account = positions.get(e.accountId);
    touched.add(account);
    if (e.type === "abertura") account.opening += e.cents;
    if (e.type === "aporte") account.contributions += e.cents;
    if (e.type === "rendimento") account.yields += e.cents;
    if (e.type === "resgate") account.withdrawals += e.cents;
    if (e.type === "transferencia") {
      const destination = positions.get(e.destinationId);
      if (!destination || destination === account) throw Error("Destino da transferência inválido.");
      account.transfersOut += e.cents;
      account.balance -= e.cents;
      destination.transfersIn += e.cents;
      destination.balance += e.cents;
      touched.add(destination);
    } else account.balance += e.type === "resgate" ? -e.cents : e.cents;
  }
  closeDay();
  return [...positions.values()];
}

// Cria ou edita a conta e sua meta. Metas são referências e não movimentam dinheiro.
function savePortfolioAccount(data, values) {
  data.portfolio ??= { version: 1, accounts: [], events: [] };
  const id = values.id || newId();
  const previous = data.portfolio.accounts.find((x) => x.id === id);
  if (values.id && !previous) throw Error("Investimento não encontrado.");
  const account = {
    id,
    name: String(values.name || "").trim(),
    goal: String(values.goal || "").trim(),
    target: values.target ? decimalCents(values.target, true) : 0,
    ...(previous?.archived ? { archived: true } : {}),
  };
  // Atualização de metadados não cria aportes nem altera o saldo.
  const kind = values.goalKind ?? previous?.goalKind ?? "meta";
  const deadline = values.goalDeadline ?? previous?.goalDeadline ?? "";
  if (!OBJECTIVE_TYPES.includes(kind) || (deadline && !isISODate(deadline)))
    throw Error("Tipo ou prazo do objetivo inválido.");
  if (account.target) {
    account.goalKind = kind;
    if (deadline) account.goalDeadline = deadline;
  }
  const index = data.portfolio.accounts.findIndex((x) => x.id === id);
  if (index === -1) data.portfolio.accounts.push(account);
  else {
    data.portfolio.accounts[index] = account;
    const transfers = new Map(data.portfolio.events
      .filter((event) => event.accountId === id && (event.type === "aporte" || event.type === "resgate"))
      .map((event) => [event.id, event.type]));
    for (const item of data.items) {
      const type = transfers.get(item.portfolioEventId);
      if (type) item.title = (type === "aporte" ? "Aporte · " : "Resgate · ") + account.name;
    }
  }
}

// Arquivamento é reversível e nunca apaga eventos, metas ou transferências.
function setPortfolioArchived(data, id, archived, today = localISODate()) {
  const account = data.portfolio?.accounts.find((x) => x.id === id);
  if (!account || typeof archived !== "boolean") throw Error("Investimento inválido.");
  if (archived) {
    const position = portfolioPosition(data, today).find((p) => p.id === id);
    if (position.balance !== 0 || data.portfolio.events.some((e) => (e.accountId === id || e.destinationId === id) && e.date > today))
      throw Error("Resgate a posição e resolva os movimentos futuros antes de arquivar.");
  }
  if (archived) account.archived = true;
  else delete account.archived;
}

// Atualiza a transferência de forma conjunta. A validação global decide se pode persistir.
function changePortfolioEvent(data, options) {
  if (!data.portfolio)
    throw Error("Crie um investimento antes de registrar eventos.");
  const id = options.id || newId();
  const index = data.portfolio.events.findIndex((e) => e.id === id);
  if ((options.id || options.remove) && index < 0) throw Error("Movimento não encontrado.");
  const original = data.portfolio.events[index];
  if (original && data.portfolio.accounts.some((a) => (a.id === original.accountId || a.id === original.destinationId) && a.archived))
    throw Error("Reative o investimento antes de alterar seu histórico.");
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
  if (account.archived) throw Error("Reative o investimento antes de registrar movimentos.");
  if (!PORTFOLIO_TYPES.has(options.type) || !isISODate(options.date)) throw Error("Movimento inválido.");
  const destination = options.type === "transferencia" ? data.portfolio.accounts.find(a => a.id === options.destinationId) : null;
  if (options.type === "transferencia" && (!destination || destination.archived || destination.id === account.id))
    throw Error("Selecione outro investimento ativo como destino.");
  const event = {
    id,
    accountId: account.id,
    ...(destination ? { destinationId: destination.id } : {}),
    type: options.type,
    date: options.date,
    cents: decimalCents(options.amount),
  };
  if (index === -1) data.portfolio.events.push(event);
  else data.portfolio.events[index] = event;
  if (event.type === "aporte" || event.type === "resgate") {
    // Uma correção de valor/data não deve desfazer a classificação histórica.
    const previousCash = linked === -1 ? null : data.items[linked];
    const category = previousCash && data.categories.includes(previousCash.category)
      ? previousCash.category : data.categories.includes("Investimentos") ? "Investimentos" : "Outros";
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

