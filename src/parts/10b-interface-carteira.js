// Apresentação de objetivos, usando exclusivamente as posições já conciliadas.
const objectiveLabels = {meta:"Metas", reserva:"Reserva", sonho:"Sonhos"};
// Exibe progresso, ritmo necessário e simulação local sem gravar movimentos.
function objectiveRecordView(r) {
  return `<article class="objective-record"><div class="spread"><strong>${esc(r.name)}</strong><span>${r.percent}%</span></div>
    <progress max="${r.target}" value="${Math.min(r.saved,r.target)}" aria-label="Progresso de ${esc(r.name)}"></progress>
    <small>${formatCents(r.saved)} de ${formatCents(r.target)}</small>
    <p class="hint">${r.complete?'Objetivo alcançado':r.overdue?'Prazo vencido':r.deadline?'Até '+fmt(r.deadline):'Sem prazo definido'}</p>
    ${r.plan.monthly !== null ? `<p class="hint">Para alcançar até ${fmt(r.deadline)}: ${formatCents(r.plan.monthly)} por mês, incluindo este mês (${r.plan.months} ${r.plan.months === 1 ? 'mês' : 'meses'}). Projeção sem rendimentos futuros.</p>` : ''}
    ${r.complete ? '' : `<details><summary>Simular aporte mensal</summary><label>Aporte mensal em reais<input type="number" data-objective-sim="${esc(r.id)}" min="0" max="999999999" step="0.01" inputmode="decimal" value="0"></label><p class="hint" data-objective-result="${esc(r.id)}" role="status" aria-live="polite">Informe o aporte para simular, sem registrar lançamentos.</p></details>`}
    <button type="button" class="secondary" data-objective-edit="${esc(r.id)}">Editar objetivo</button></article>`;
}
function objectivesView(positions, today) {
  const groups = summarizeObjectives(positions, today);
  return `<section class="panel objectives-panel" aria-labelledby="objectives-title"><div class="panel-head"><h2 id="objectives-title">Metas e sonhos</h2></div>
    <p class="hint">Organize objetivos por investimento. Os valores vêm da posição atual; não são dinheiro adicional ao patrimônio.</p>
    <div class="objectives-grid">${groups.map(g=>`<section class="objective-group" data-objective-kind="${g.kind}"><h3>${esc(objectiveLabels[g.kind])}</h3>
      <strong class="objective-total">${formatCents(g.saved)}</strong><small>${g.records.length} objetivo(s) · ${g.completed} concluído(s)</small>
      ${g.records.length ? `<p class="hint">Faltam ${formatCents(g.remaining)} no total</p>${g.records.map(objectiveRecordView).join('')}` : `<p class="hint">Nenhum objetivo. Defina um ao cadastrar ou editar um investimento.</p>`}</section>`).join('')}</div></section>`;
}
// Apresenta caixa e posição como valores separados e mantém eventos editáveis no livro de origem.
function portfolioView(data, today, state, isOpen) {
  const book = data.portfolio ?? { accounts: [], events: [] };
  const positions = portfolioPosition(data, today);
  const money = formatCents;
  const selected = book.accounts.find((x) => x.id === state.account);
  const activeAccounts = book.accounts.filter((x) => !x.archived);
  const current = book.events.find((x) => x.id === state.event);
  const kind = {
    abertura: "Posição inicial",
    aporte: "Aporte do caixa",
    rendimento: "Rendimento creditado",
    resgate: "Resgate para o caixa",
    transferencia: "Transferência entre investimentos",
  };
  const portfolio = positions.reduce((sum, p) => sum + p.balance, 0);
  const cash = availableTodayCents(data, today);
  const option = (id, label, value) =>
    `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(label)}</option>`;
  const cards = positions
    .map(
      (p) => `<section class="panel"><h2>${esc(p.name)}</h2>${p.archived ? '<p class="hint">Arquivado · histórico preservado</p>' : ""}
    <p>Posição <strong>${money(p.balance)}</strong></p>
    <dl class="portfolio-metrics"><div><dt>Aportes</dt><dd>${money(p.contributions)}</dd></div><div><dt>Rendimentos</dt><dd>${money(p.yields)}</dd></div><div><dt>Resgates</dt><dd>${money(p.withdrawals)}</dd></div><div><dt>Transferências recebidas</dt><dd>${money(p.transfersIn)}</dd></div><div><dt>Transferências enviadas</dt><dd>${money(p.transfersOut)}</dd></div></dl>
    ${p.target ? `<p class="hint">${esc(objectiveLabels[objectiveKind(p)])} · ${esc(p.goal || p.name)}</p>` : ""}
    <div class="actions"><button class="secondary" type="button" data-position-edit="${esc(p.id)}">Editar investimento</button><button class="secondary" type="button" data-position-archive="${esc(p.id)}" data-archived="${p.archived ? "true" : "false"}">${p.archived ? "Reativar" : "Arquivar"}</button></div></section>`,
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
    <p>${fmt(e.date)} · ${esc(book.accounts.find((x) => x.id === e.accountId)?.name)}${e.destinationId ? " → " + esc(book.accounts.find(x => x.id === e.destinationId)?.name) : ""}</p><div class="actions">
    <button type="button" data-invest-edit="${esc(e.id)}" ${book.accounts.some(a => a.archived && (a.id === e.accountId || a.id === e.destinationId)) ? "disabled" : ""}>Editar movimento</button>
    <button type="button" data-invest-delete="${esc(e.id)}" ${book.accounts.some(a => a.archived && (a.id === e.accountId || a.id === e.destinationId)) ? "disabled" : ""}>Excluir movimento</button></div></div>`,
    )
    .join("");
  return `<div class="heading"><div><h1>Investimentos</h1><p>Controle posições, transferências e metas vinculadas.</p></div></div>
    <div class="report-summary portfolio-summary">
      <div class="card"><span>Caixa disponível</span><strong data-patrimony="cash">${money(cash)}</strong></div>
      <div class="card"><span>Patrimônio investido</span><strong data-patrimony="position">${money(portfolio)}</strong></div>
      <div class="card portfolio-total"><span>Caixa + posição</span><strong data-patrimony="total">${money(cash + portfolio)}</strong></div>
    </div>
    <p class="hint">Aportes antigos permanecem no histórico de caixa. Para acompanhar um investimento já existente, registre sua posição inicial uma única vez.</p>
    <div class="portfolio-forms">
      <details class="panel" id="portfolio-account-tools" name="portfolio-tools" data-keep-open ${selected || (!current && isOpen("portfolio-account-tools")) ? "open" : ""}>
      <summary id="portfolio-account-toggle">${selected ? "Editar investimento" : ` ${uiIcon("plus")} Novo investimento`}</summary>
      <form id="portfolio-account">
        <label>Nome<input name="name" required maxlength="70" value="${esc(selected?.name || "")}"></label>
        <label>Nome do objetivo (meta, reserva ou sonho)<input name="goal" maxlength="70" value="${esc(selected?.goal || "")}"></label>
        <label>Objetivo em reais<input name="target" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" value="${selected?.target ? selected.target / 100 : ""}"></label>
        <div class="form-grid"><label>Tipo de objetivo<select name="goalKind">${OBJECTIVE_TYPES.map(k=>option(k,objectiveLabels[k],selected?.goalKind || "meta")).join("")}</select></label><label>Prazo (opcional)<input name="goalDeadline" type="date" min="0100-01-01" max="9999-12-31" value="${esc(selected?.goalDeadline || "")}"></label></div>
        <p class="hint">O progresso é calculado pela posição do investimento. Deixe o valor-alvo vazio para não vincular um objetivo.</p>
        <div class="actions"><button class="primary">Salvar investimento</button>${selected ? '<button type="button" id="portfolio-account-reset">Novo investimento</button>' : ""}</div>
      </form></details>
      ${
        activeAccounts.length
          ? `<details class="panel" id="portfolio-event-tools" name="portfolio-tools" data-keep-open ${current || (!selected && isOpen("portfolio-event-tools") && !isOpen("portfolio-account-tools")) ? "open" : ""}>
      <summary id="portfolio-event-toggle">${current ? "Corrigir movimento" : "Registrar movimento"}</summary>
      <form id="portfolio-event">
        <label>Investimento<select name="accountId" required>${activeAccounts.map((a) => option(a.id, a.name, current?.accountId || selected?.id)).join("")}</select></label>
        <label>Movimento<select name="type" required>${Object.entries(kind)
          .map(([k, v]) => option(k, v, current?.type))
          .join("")}</select></label>
        <label id="portfolio-destination" ${current?.type === "transferencia" ? "" : "hidden"}>Investimento de destino<select name="destinationId" ${current?.type === "transferencia" ? "required" : "disabled"}><option value="">Selecione o destino</option>${activeAccounts.map(a => option(a.id,a.name,current?.destinationId)).join("")}</select><small>Não altera o caixa disponível.</small></label>
        <label>Data<input name="date" type="date" required min="0100-01-01" max="${today}" value="${current?.date || today}"></label>
        <label>Valor em reais<input name="amount" required type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" value="${current ? current.cents / 100 : ""}"></label>
        <div class="actions"><button class="primary">Salvar movimento</button>${current ? '<button type="button" id="portfolio-event-reset">Novo movimento</button>' : ""}</div>
      </form></details>`
          : emptyState("Carteira sem posições ativas.", "Use Novo investimento ou reative uma posição para registrar movimentos.", "wallet")
      }
    </div>
    ${objectivesView(positions,today)}
    ${cards ? `<div class="report-columns portfolio-positions">${cards}</div>` : ""}
    <section class="panel"><h2>Histórico de movimentos</h2>${rows + window.pager || emptyState("Nenhum movimento registrado.", "Aportes, resgates e rendimentos aparecem aqui.", "wallet")}</section>`;
}

// Encaminha alterações a store com um rascunho único para caixa e patrimônio.
function bindPortfolio(state, { data, store, render, toast }) {
  // A prévia lê a posição conciliada e atualiza somente texto; nenhuma gravação ocorre.
  for (const input of document.querySelectorAll('[data-objective-sim]')) {
    input.oninput = () => {
      const result = [...document.querySelectorAll('[data-objective-result]')]
        .find(node => node.getAttribute('data-objective-result') === input.getAttribute('data-objective-sim'));
      if (!result) return;
      try {
        const today = localISODate();
        const position = portfolioPosition(data(), today)
          .find(item => item.id === input.getAttribute('data-objective-sim') && !item.archived);
        if (!position?.target) throw Error('Objetivo indisponível.');
        const simulated = simulateObjective(position.balance, position.target, decimalCents(input.value, true), position.goalDeadline || '', today);
        result.textContent = simulated.deadlinePassed
          ? 'Prazo vencido. Altere a data do objetivo para comparar um novo plano; nenhum lançamento foi registrado.'
          : simulated.atDeadline === null
          ? `${simulated.projectedMonth ? 'Conclusão estimada: ' + simulated.projectedMonth.slice(5) + '/' + simulated.projectedMonth.slice(0, 4) + '. ' : 'Sem data estimada. '}Sem prazo para comparar. Simulação sem rendimentos futuros.`
          : `${simulated.projectedMonth ? 'Conclusão estimada: ' + simulated.projectedMonth.slice(5) + '/' + simulated.projectedMonth.slice(0, 4) + '. ' : 'Sem data estimada. '}Até o prazo: ${formatCents(simulated.atDeadline)}; ${simulated.reachesDeadline ? 'alvo atingido' : 'alvo não atingido'}. Simulação sem rendimentos futuros.`;
      } catch (error) {
        result.textContent = error.message;
      }
    };
  }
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
    if (name === "event") {
      const type = form.elements.type, origin = form.elements.accountId, dest = form.elements.destinationId;
      const syncDestination = () => {
        const visible = type.value === "transferencia";
        dest.closest("label").hidden = !visible;
        dest.disabled = !visible; dest.required = visible;
        for (const o of dest.options) o.disabled = o.value === origin.value;
        if (dest.value === origin.value) dest.value = "";
      };
      type.addEventListener("change",syncDestination);
      origin.addEventListener("change",syncDestination);
      syncDestination();
    }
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
    ["objective-edit", "account"],
    ["invest-edit", "event"],
    ["portfolio-page", "page"],
  ]) {
    for (const button of document.querySelectorAll(`[data-${attr}]`)) {
      button.onclick = () => {
        const value = button.getAttribute("data-" + attr);
        if (field === "page") state.page = Number(value);
        else {
          state.account = field === "account" ? value : null;
          state.event = field === "event" ? value : null;
        }
        render();
        if (field === "page") document.querySelector("#portfolio-page-status")?.focus();
        else
          document
            .querySelector(
              "#portfolio-" + field + " input, #portfolio-" + field + " select",
            )
            ?.focus();
      };
    }
  }
  for (const button of document.querySelectorAll("[data-position-archive]")) {
    button.onclick = () => {
      const archive = button.dataset.archived !== "true";
      if (archive && !confirm("Arquivar este investimento? Seu histórico será preservado e você poderá reativá-lo.")) return;
      void commit((draft) => setPortfolioArchived(draft, button.dataset.positionArchive, archive), archive ? "Investimento arquivado" : "Investimento reativado");
    };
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

