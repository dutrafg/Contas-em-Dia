// Apresenta caixa e posição como valores separados e mantém eventos editáveis no livro de origem.
function portfolioView(data, today, state) {
  const book = data.portfolio ?? { accounts: [], events: [] };
  const positions = portfolioPosition(data, today);
  const money = formatCents;
  const selected = book.accounts.find((x) => x.id === state.account);
  const current = book.events.find((x) => x.id === state.event);
  const kind = {
    abertura: "Posição inicial",
    aporte: "Aporte do caixa",
    rendimento: "Rendimento creditado",
    resgate: "Resgate para o caixa",
  };
  const portfolio = positions.reduce((sum, p) => sum + p.balance, 0);
  const cash = availableTodayCents(data, today);
  const option = (id, label, value) =>
    `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(label)}</option>`;
  const cards = positions
    .map(
      (p) => `<section class="panel"><h2>${esc(p.name)}</h2>
    <p>Posição <strong>${money(p.balance)}</strong></p>
    <p>Aportes ${money(p.contributions)} · Rendimentos ${money(p.yields)} · Resgates ${money(p.withdrawals)}</p>
    ${p.target ? `<p>${esc(p.goal || "Meta vinculada")} · ${money(p.balance)} de ${money(p.target)}</p>` : ""}
    <button type="button" data-position-edit="${esc(p.id)}">Editar investimento</button></section>`,
    )
    .join("");
  const window = pageWindow(
    book.events.slice().sort((a, b) => b.date.localeCompare(a.date)),
    state.page,
    "portfolio",
  );
  const rows = window.records
    .map(
      (
        e,
      ) => `<div class="limit-row"><div class="spread"><strong>${esc(kind[e.type])}</strong><span>${money(e.cents)}</span></div>
    <p>${fmt(e.date)} · ${esc(book.accounts.find((x) => x.id === e.accountId)?.name)}</p><div class="actions">
    <button type="button" data-invest-edit="${esc(e.id)}">Editar movimento</button>
    <button type="button" data-invest-delete="${esc(e.id)}">Excluir movimento</button></div></div>`,
    )
    .join("");
  return `<div class="heading"><div><h1>Investimentos</h1><p>Controle posições, transferências e metas vinculadas.</p></div></div>
    <div class="report-summary">
      <div class="card"><span>Caixa disponível</span><strong data-patrimony="cash">${money(cash)}</strong></div>
      <div class="card"><span>Patrimônio investido</span><strong data-patrimony="position">${money(portfolio)}</strong></div>
      <div class="card"><span>Caixa + posição</span><strong data-patrimony="total">${money(cash + portfolio)}</strong></div>
    </div>
    <p class="hint">Aportes antigos permanecem no histórico de caixa. Para acompanhar um investimento já existente, registre sua posição inicial uma única vez.</p>
    <div class="columns">
      <form id="portfolio-account" class="panel"><h2>${selected ? "Editar investimento" : "Novo investimento"}</h2>
        <label>Nome<input name="name" required maxlength="70" value="${esc(selected?.name || "")}"></label>
        <label>Nome da meta ou reserva<input name="goal" maxlength="70" value="${esc(selected?.goal || "")}"></label>
        <label>Objetivo em reais<input name="target" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" value="${selected?.target ? selected.target / 100 : ""}"></label>
        <div class="actions"><button class="primary">Salvar investimento</button>${selected ? '<button type="button" id="portfolio-account-reset">Novo investimento</button>' : ""}</div>
      </form>
      ${
        book.accounts.length
          ? `<form id="portfolio-event" class="panel"><h2>${current ? "Corrigir movimento" : "Registrar movimento"}</h2>
        <label>Investimento<select name="accountId" required>${book.accounts.map((a) => option(a.id, a.name, current?.accountId || selected?.id)).join("")}</select></label>
        <label>Movimento<select name="type" required>${Object.entries(kind)
          .map(([k, v]) => option(k, v, current?.type))
          .join("")}</select></label>
        <label>Data<input name="date" type="date" required min="0100-01-01" max="${today}" value="${current?.date || today}"></label>
        <label>Valor em reais<input name="amount" required type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" value="${current ? current.cents / 100 : ""}"></label>
        <div class="actions"><button class="primary">Salvar movimento</button>${current ? '<button type="button" id="portfolio-event-reset">Novo movimento</button>' : ""}</div>
      </form>`
          : ""
      }
    </div>
    <div class="report-columns">${cards}</div>
    <section class="panel"><h2>Histórico de movimentos</h2>${rows + window.pager || "<p>Nenhum movimento registrado.</p>"}</section>`;
}

// Encaminha alterações a store com um rascunho único para caixa e patrimônio.
function bindPortfolio(state, { data, store, render, toast }) {
  const commit = async (change, message) => {
    try {
      const draft = structuredClone(data());
      change(draft);
      if (await store(false, draft)) {
        state.account = null;
        state.event = null;
        state.page = 0;
        log("investimentos", "movimento_confirmado");
        render();
        toast(message);
      }
    } catch (error) {
      log("investimentos", "movimento_rejeitado", "warn", {
        errorName: error.name,
      });
      toast(error.message);
    }
  };
  for (const [name, field, change, message] of [
    ["account", "account", savePortfolioAccount, "Investimento salvo"],
    ["event", "event", changePortfolioEvent, "Movimento salvo"],
  ]) {
    const form = document.querySelector("#portfolio-" + name);
    if (!form) continue;
    form.onsubmit = (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      void commit(
        (draft) => change(draft, { ...fields, id: state[field] }),
        message,
      );
    };
    document
      .querySelector("#portfolio-" + name + "-reset")
      ?.addEventListener("click", () => {
        state[field] = null;
        render();
      });
  }
  for (const [attr, field] of [
    ["position-edit", "account"],
    ["invest-edit", "event"],
    ["portfolio-page", "page"],
  ]) {
    for (const button of document.querySelectorAll(`[data-${attr}]`)) {
      button.onclick = () => {
        const value = button.getAttribute("data-" + attr);
        state[field] = field === "page" ? Number(value) : value;
        render();
        if (field !== "page")
          document
            .querySelector(
              "#portfolio-" + field + " input, #portfolio-" + field + " select",
            )
            ?.focus();
      };
    }
  }
  for (const button of document.querySelectorAll("[data-invest-delete]")) {
    button.onclick = () => {
      if (
        confirm("Excluir movimento e sua transferência vinculada, se houver?")
      )
        void commit(
          (draft) =>
            changePortfolioEvent(draft, {
              id: button.dataset.investDelete,
              remove: true,
            }),
          "Movimento excluído",
        );
    };
  }
}
