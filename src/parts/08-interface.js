const UI_ICON_PATHS = {
  resumo:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  lancamentos:'<path d="M5 7h14m-4-4 4 4-4 4M19 17H5m4-4-4 4 4 4"/>',
  agenda:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  limites:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>',
  relatorios:'<path d="M4 20V4m0 16h16M9 16v-5m5 5V7m5 9V4"/>',
  investimentos:'<path d="m3 17 6-6 4 4 8-9m-6 0h6v6"/>',
  ajustes:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  edit: '<path d="m14 5 5 5M4 20l5-1 11-11-4-4L5 15l-1 5Z"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  incoming: '<path d="M7 4v13m-4-4 4 4 4-4m3 5h6"/>',
  outgoing: '<path d="M7 18V5m-4 4 4-4 4 4m3 9h6"/>',
  wallet: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6"/>',
  empty: '<path d="M4 5h16v14H4zM4 13h5l2 2h2l2-2h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  appearance: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/>',
  notices: '<path d="M18 8a6 6 0 0 0-12 0v5l-2 3h16l-2-3V8m-8 11h4"/>',
};
function uiIcon(name) {
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICON_PATHS[name]}</svg>`;
}

// Modelo visual compartilhado por estados vazios com e sem dados filtrados.
function emptyState(title, description = "", icon = "empty") {
  return `<div class="empty-state"><span class="empty-state-icon">${uiIcon(icon)}</span><div><strong>${esc(title)}</strong>${description ? `<p>${esc(description)}</p>` : ""}</div></div>`;
}

var money2 = (n) =>
  Number.isFinite(n) ? currencyFormatter.format(n) : "Valor inválido";
var esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
var today = () => localISODate();
var month = () => today().slice(0, 7);
var fmt = (d) =>
  /* @__PURE__ */ new Date(d + "T12:00:00").toLocaleDateString("pt-BR");
function pageWindow(records, requested, kind) {
  const pages = Math.max(1, Math.ceil(records.length / 50));
  const page = Math.max(
    0,
    Math.min(Number.isInteger(requested) ? requested : 0, pages - 1),
  );
  const pager =
    pages > 1
      ? `<div class="actions entry-pager"><button data-${kind}-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Anterior</button><span id="${kind}-page-status" class="page-status" tabindex="-1" role="status">Página ${page + 1} de ${pages} · ${page*50+1}–${Math.min(records.length,(page+1)*50)} de ${records.length}</span><button data-${kind}-page="${page + 1}" ${page + 1 >= pages ? "disabled" : ""}>Próxima</button></div>`
      : "";
  return { records: records.slice(page * 50, page * 50 + 50), pager };
}
// Indicadores compartilham as mesmas regras do resumo e do relatório financeiro.
function dashboardModel(data, date, forecastDate = date) {
  const first = date.slice(0,7) + "-01";
  const dailyDelta = new Map();
  const totals = financialSnapshot(data,date,date.slice(0,7),forecastDate,(item,delta)=>{
    if (item.status === "realizado" && item.date <= date)
      dailyDelta.set(item.date,(dailyDelta.get(item.date) || 0) + delta);
  });
  let balance = totals.opening;
  const daily = Array.from({length:Number(date.slice(8,10))},(_,i)=>{
    const day = first.slice(0,8)+String(i+1).padStart(2,"0");
    balance += dailyDelta.get(day) || 0;
    return {date:day,balance};
  });
  const categories = [...totals.categories].sort((a,b)=>b[1]-a[1]);
  const goals = portfolioPosition(data,date).filter(p=>p.target>0 && !p.archived);
  return {totals, daily, categories, goals, realizedExpense:totals.saida, plannedExpense:totals.planned.saida, available:totals.available};
}
function dashboardCharts(data,date, m = dashboardModel(data,date)) {
  const nums=m.daily.map(d=>d.balance);
  // Quando todos os saldos são zero, a linha central representa zero, não o teto.
  let min=Math.min(0,...nums), max=Math.max(0,...nums);
  if (min === max) { min=-1; max=1; }
  const range=max-min;
  const x=i=>nums.length===1?300:36+i*528/(nums.length-1), y=v=>20+(max-v)*128/range;
  const points=nums.map((v,i)=>`${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const peak=Math.max(1,m.realizedExpense,m.plannedExpense);
  const bar=(label,v,scale,kind)=>`<div class="metric-bar"><div class="spread"><span>${esc(label)}</span><strong>${formatCents(v)}</strong></div><div class="track" aria-hidden="true"><div class="fill ${kind}" style="width:${v/scale*100}%"></div></div></div>`;
  const categories=m.categories.slice(0,6);
  if(m.categories.length>6) categories.push(["Demais categorias",m.categories.slice(6).reduce((n,c)=>n+c[1],0)]);
  const scale=Math.max(1,...categories.map(c=>c[1]));
  return `<section class="dashboard-insights" aria-label="Indicadores do mês"><section class="panel cash-chart"><div class="panel-head"><h2>Evolução do saldo</h2><span class="hint">Realizado até hoje</span></div><strong class="chart-total" data-daily-balance="${m.available}">${formatCents(m.available)}</strong><svg class="cash-plot" viewBox="0 0 600 176" role="img" aria-label="Evolução do saldo diário, com valores na tabela abaixo"><line x1="36" y1="${y(0)}" x2="564" y2="${y(0)}" stroke="currentColor" opacity=".25" stroke-dasharray="4 5"/><polyline points="${points}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><circle cx="${x(nums.length-1)}" cy="${y(nums.at(-1))}" r="4" fill="var(--accent)"/><text x="36" y="170" fill="currentColor" font-size="12">${nums.length===1?"":"Dia 1"}</text><text x="${nums.length===1?300:564}" y="170" text-anchor="${nums.length===1?"middle":"end"}" fill="currentColor" font-size="12">Dia ${nums.length}</text></svg><details class="chart-details"><summary>Ver valores por dia</summary><div class="chart-table" role="region" aria-label="Valores diários" tabindex="0">${m.daily.map(d=>`<div class="spread"><span>${fmt(d.date)}</span><strong>${formatCents(d.balance)}</strong></div>`).join("")}</div></details></section><section class="panel"><h2>Despesas do mês</h2><p class="hint">Movimentações do mês inteiro, sem somar aportes.</p>${bar("Realizadas",m.realizedExpense,peak,"danger")}${bar("Previstas",m.plannedExpense,peak,"warning")}<h3>Gastos por categoria</h3>${categories.length?categories.map(([name,v])=>bar(name,v,scale,"danger")).join(""):'<p class="hint">Nenhuma despesa realizada neste mês.</p>'}</section>${m.goals.length?`<section class="panel dashboard-goals"><div class="panel-head"><h2>Metas e sonhos</h2><button data-tab="investimentos">Ver carteira</button></div>${m.goals.slice(0,5).map(p=>`<div class="goal-progress"><div class="spread"><strong>${esc(p.goal||p.name)}</strong><span>${goalPercent(p.balance,p.target)}%</span></div><progress max="${p.target}" value="${Math.min(p.balance,p.target)}" aria-label="Progresso da meta"></progress><small>${formatCents(p.balance)} de ${formatCents(p.target)}</small></div>`).join("")}</section>`:""}</section>`;
}
// Resume despesas dos meses fechados e a reserva observada na carteira.
function financialHealthView(data, date, positions) {
  const target = data.uiPreferences?.coverageMonths ?? 6;
  const health = financialHealth(data.items, positions, date, target);
  const decimal = value => (value / 10).toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  return `<details class="panel health-summary"><summary>Reserva de emergência e indicadores</summary>
    <p class="hint">Referência: até três meses fechados com registros realizados. Aportes e resgates não são despesas nem renda.</p>
    <label>Meta de cobertura em meses<select id="coverage-months">${[3,6,9,12].map(n=>`<option value="${n}" ${n===target?'selected':''}>${n} meses</option>`).join('')}</select></label>
    <p>Reserva identificada na carteira: <strong>${formatCents(health.reserve)}</strong></p>
    ${health.average === null ? '<p class="hint">Histórico insuficiente nos três meses fechados.</p>' : `<p>Média de despesas (${health.months.length} ${health.months.length===1?'mês':'meses'} com registros): <strong>${formatCents(health.average)}</strong></p><p>Valor para ${target} meses: <strong>${formatCents(health.recommended)}</strong> · Faltam ${formatCents(health.gap)}</p>`}
    <p>Fôlego estimado: ${health.coverageTenths === null ? 'indisponível sem despesas no período' : decimal(health.coverageTenths) + ' meses'}.</p>
    <p>Taxa de poupança do período (renda recebida menos despesas, dividida pela renda): ${health.savingsRateTenths === null ? 'indisponível sem renda registrada' : decimal(health.savingsRateTenths) + '%'}.</p>
    <p class="hint">Indicadores informativos; o valor do investimento é o saldo informado e conciliado.</p></details>`;
}
function createViews(ctx) {
  function nav2() {
    const tab2 = ctx.tab();
    return `<div class="navigation-shell"><button class="nav-step" id="nav-previous" type="button" aria-label="Ver módulos anteriores" aria-controls="module-nav" hidden>${uiIcon("left")}</button><nav id="module-nav" aria-label="Navega\xE7\xE3o principal">${[
      ["resumo", "Resumo"],
      ["lancamentos", "Lan\xE7amentos"],
      ["agenda", "Agenda"],
      ["limites", "Limites"],
      ["relatorios", "Relatórios"],
      ["investimentos", "Investimentos"],
      ["ajustes", "Ajustes"],
    ]
      .map(
        ([id, label]) =>
          `<button data-tab="${id}" class="${tab2 === id ? "active" : ""}" ${tab2 === id ? 'aria-current="page"' : ""}>${uiIcon(id)}<span>${label}</span></button>`,
      )
      .join("")}</nav><button class="nav-step" id="nav-next" type="button" aria-label="Ver mais módulos" aria-controls="module-nav" hidden>${uiIcon("right")}</button></div>`;
  }
  function summary2() {
    const data2 = ctx.data();
    const date = today();
    const commitments = plannedOverview(data2.items, date);
    const projectionDate = ctx.forecastDate?.() || date;
    const dashboard = dashboardModel(data2, date, projectionDate);
    const totals = dashboard.totals;
    const periodLabel = new Intl.DateTimeFormat("pt-BR", {month:"long", year:"numeric"}).format(new Date(today()+"T12:00:00"));
    const alerts = ctx.alerts?.() || [];
    const alertPage = Math.max(
      0,
      Math.min(ctx.alertPage?.() || 0, Math.ceil(alerts.length / 50) - 1),
    );
    const alertPager =
      alerts.length > 50
        ? `<div class="actions"><button data-alert-page="${alertPage - 1}" ${alertPage === 0 ? "disabled" : ""}>Anterior</button><span role="status">Página ${alertPage + 1} de ${Math.ceil(alerts.length / 50)} (${alerts.length} avisos)</span><button data-alert-page="${alertPage + 1}" ${alertPage + 1 >= Math.ceil(alerts.length / 50) ? "disabled" : ""}>Próxima</button></div>`
        : "";
    const balanceCards = `<section class="balance-grid"><article class="card highlight"><span>Saldo dispon\xEDvel hoje</span><strong data-cash-available class="${totals.available < 0 ? "red" : ""}">${formatCents(totals.available)}</strong><small>Movimentos de caixa realizados até hoje</small></article><article class="card forecast-card"><label for="projection-date">Saldo previsto at\xE9 esta data</label><input id="projection-date" type="date" value="${projectionDate}" min="${today()}" max="9999-12-31"><strong class="${totals.projected < 0 ? "red" : ""}">${formatCents(totals.projected)}</strong><small>Inclui lan\xE7amentos previstos. Eles ainda n\xE3o foram realizados.</small></article></section><section class="month-cards" aria-label="Resumo do m\xEAs"><article class="card flow-income"><span>Entradas do m\xEAs</span><strong class="green">${formatCents(totals.entrada)}</strong><small>Recebimentos confirmados no mês inteiro</small></article><article class="card flow-expense"><span>Sa\xEDdas do m\xEAs</span><strong class="red">${formatCents(totals.saida)}</strong><small>Despesas confirmadas no mês inteiro</small></article><article class="card flow-transfer"><span>Aportes no m\xEAs</span><strong class="blue">${formatCents(totals.investimento)}</strong><small>Aportes confirmados no mês inteiro</small></article><article class="card flow-transfer"><span>Resgates no mês</span><strong class="blue">${formatCents(totals.resgate)}</strong><small>Resgates confirmados no mês inteiro</small></article></section>`;
    return `<div class="heading"><div><p class="eyebrow period-label">${esc(periodLabel)}</p><h1>Visão financeira</h1><p>Seu caixa, compromissos e movimentações em um só lugar.</p></div><button class="primary" id="new">${uiIcon("plus")} Novo lan\xE7amento</button></div>${balanceCards}${
      alerts.length
        ? `<section class="panel alert-panel" aria-live="polite"><h2>Para ficar em dia</h2>${alerts
            .slice(alertPage * 50, alertPage * 50 + 50)
            .map((alert) => `<p>${esc(alert.message)}</p>`)
            .join("")}${alertPager}</section>`
        : ""
    }${financialHealthView(data2,date,dashboard.goals)}${dashboardCharts(data2,date,dashboard)}<div class="columns"><section class="panel commitments-panel"><div class="panel-head"><h2>Pr\xF3ximos compromissos</h2><button data-tab="agenda">Ver agenda \u2192</button></div>${commitments.overdueCount ? `<div class="commitments-overdue"><h3>Pendências vencidas <span>${commitments.overdueCount}</span></h3><p class="hint">Movimentos previstos com data anterior a hoje, ainda não confirmados.</p>${list2(commitments.overdue)}${commitments.overdueCount > commitments.overdue.length ? `<p class="hint">Mostrando ${commitments.overdue.length} de ${commitments.overdueCount}. Consulte todos em Lançamentos.</p>` : ""}</div>` : ""}<h3 class="commitments-next">A partir de hoje <span>${commitments.upcomingCount}</span></h3>${commitments.upcoming.length ? list2(commitments.upcoming) : emptyState("Nenhum lançamento previsto.", "Use a Agenda para acompanhar as próximas receitas e despesas.", "agenda")}${commitments.upcomingCount > commitments.upcoming.length ? `<p class="hint">Mostrando ${commitments.upcoming.length} de ${commitments.upcomingCount}. Consulte todos em Lançamentos.</p>` : ""}</section><section class="panel"><div class="panel-head"><h2>Limites do m\xEAs</h2><button data-tab="limites">Ajustar \u2192</button></div><div id="limits-summary">${limitRows(budgetSnapshot(data2, today())) || emptyState("Nenhum limite configurado.", "Defina um teto por categoria em Limites.", "limites")}</div></section></div>`;
  }
  function list2(items) {
    return `<div class="item-list">${items.map((i) => `<div class="item"><div class="symbol ${reportedType(i) === "resgate" ? "resgate" : i.type}">${uiIcon(i.type === "entrada" ? "incoming" : i.type === "saida" ? "outgoing" : "wallet")}</div><div class="item-info"><strong>${esc(i.title)}${i.installment ? ` \xB7 Parcela ${i.installment.index} de ${i.installment.total}` : ""}</strong><small>${fmt(i.date)} \xB7 ${reportedType(i) === "resgate" ? "Resgate para o caixa · " : ""}${esc(i.category || i.type)} \xB7 ${i.status === "previsto" ? "Previsto" : "Realizado"}</small>${i.installment && i.status === "previsto" ? `<button data-cancel-installments="${esc(i.installment.groupId)}" class="link-button">Cancelar parcelas futuras</button>` : ""}</div><strong class="amount ${i.type}">${i.type === "entrada" ? "+" : "\u2212"} ${formatCents(i.cents)}</strong><button class="icon-button" data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.title)}">${uiIcon("edit")}</button></div>`).join("")}</div>`;
  }
  function empty2(s) {
    return emptyState(s);
  }
  function entries2() {
    const data2 = ctx.data();
    const filter = ctx.entryFilter?.() || "todos";
    const query = ctx.entryQuery?.() || {};
    const exactCents = query.amount ? decimalCents(query.amount) : null;
    const {count, page, pages, records, advancedCount} = entrySearchModel(data2.items, filter, query, exactCents, ctx.entryPage?.() || 0);
    const pager = pages > 1
      ? `<div class="actions entry-pager"><button data-entry-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Anterior</button><span id="entry-page-status" class="page-status" tabindex="-1" role="status">Página ${page + 1} de ${pages} · ${page*50+1}–${Math.min(count,(page+1)*50)} de ${count}</span><button data-entry-page="${page + 1}" ${page + 1 >= pages ? "disabled" : ""}>Próxima</button></div>` : "";
    const seriesWindow = pageWindow(
      data2.recurring || [],
      ctx.seriesPage?.(),
      "series",
    );
    const series = seriesWindow.records
      .map(
        (s) =>
          `<div class="item"><div class="item-info"><strong>${esc(s.title)}</strong><small>Todo m\xEAs \xB7 ${s.endedAt ? "Encerrada" : s.paused ? "Pausada" : "Ativa"}</small></div><div class="actions"><button data-recurring="${esc(s.id)}" data-action="${s.paused ? "resume" : "pause"}" ${s.endedAt ? "disabled" : ""}>${s.paused ? "Retomar" : "Pausar"}</button><button data-recurring="${esc(s.id)}" data-action="end" ${s.endedAt ? "disabled" : ""}>Encerrar</button></div></div>`,
      )
      .join("");
    return `<div class="heading"><div><h1>Lan\xE7amentos</h1><p>Entradas, despesas, aportes e resgates em um só lugar.</p></div><button class="primary" id="new">${uiIcon("plus")} Novo lan\xE7amento</button></div><section class="panel"><div class="panel-head"><h2>Hist\xF3rico</h2><select id="filter" aria-label="Filtrar lan\xE7amentos"><option value="todos" ${filter === "todos" ? "selected" : ""}>Todos</option><option value="entrada" ${filter === "entrada" ? "selected" : ""}>Entradas</option><option value="saida" ${filter === "saida" ? "selected" : ""}>Sa\xEDdas</option><option value="investimento" ${filter === "investimento" ? "selected" : ""}>Aportes</option><option value="resgate" ${filter === "resgate" ? "selected" : ""}>Resgates</option><option value="previsto" ${filter === "previsto" ? "selected" : ""}>Previstos</option></select></div><form id="entry-search" class="entry-search">
    <div class="entry-search-bar"><label><span class="sr-only">Buscar lançamentos</span><input id="entry-search-text" name="text" type="search" value="${esc(query.text || "")}" placeholder="Buscar"></label>
    <button id="apply-entry-search" class="primary">Aplicar</button><button type="button" id="clear-entry-search" class="secondary">Limpar</button></div>
    <details id="entry-advanced" data-keep-open ${ctx.isOpen?.("entry-advanced") ? "open" : ""}>
      <summary id="entry-advanced-toggle">${uiIcon("filter")} Mais filtros${advancedCount ? ` · ${advancedCount} ${advancedCount === 1 ? "ativo" : "ativos"}` : ""}</summary>
      <div class="entry-advanced-grid"><label>Categoria<select name="category"><option value="">Todas</option>${data2.categories.map(c => `<option ${query.category===c?"selected":""} value="${esc(c)}">${esc(c)}</option>`).join("")}</select></label><label>Situação<select name="status"><option value="">Todas</option><option value="realizado" ${query.status==="realizado"?"selected":""}>Realizado</option><option value="previsto" ${query.status==="previsto"?"selected":""}>Previsto</option></select></label><label>De<input name="first" type="date" value="${esc(query.first||"")}"></label><label>Até<input name="last" type="date" value="${esc(query.last||"")}"></label><label>Valor exato (R$)<input name="amount" type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" value="${esc(query.amount||"")}"></label></div></details></form><p class="hint entry-result-count" role="status">${count} ${count === 1 ? "lançamento" : "lançamentos"}</p><div id="records">${count ? list2(records) + pager : filter === "todos" && !Object.values(query).some(Boolean) ? emptyState("Ainda não há lançamentos.", "Use Novo lançamento para registrar uma entrada ou despesa.", "lancamentos") : emptyState("Nenhum lançamento encontrado.", "Ajuste os filtros ou limpe a busca.", "search")}</div></section><section class="panel"><h2>Contas que se repetem</h2><p class="hint">As recorr\xEAncias criam previs\xF5es mensais. Voc\xEA pode pausar, retomar ou encerrar sem apagar o que j\xE1 foi realizado.</p>${(series && series + seriesWindow.pager) || empty2("Nenhuma recorr\xEAncia cadastrada.")}</section>`;
  }
  function calendar2() {
    const data2 = ctx.data(),
      viewMonth2 = ctx.viewMonth(),
      selected2 = ctx.selected();
    let [y, m] = viewMonth2.split("-").map(Number),
      first = new Date(y, m - 1, 1).getDay(),
      days = new Date(y, m, 0).getDate();
    let names = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
    let cells = Array.from({ length: first }, () => "<span></span>").join("");
    const dateToday = today();
    const {byDate, realizedCount, plannedCount} = calendarMonthModel(data2.items, viewMonth2);
    for (let day = 1; day <= days; day++) {
      const date = `${viewMonth2}-${String(day).padStart(2, "0")}`;
      const items2 = byDate.get(date) || [];
      const { income, expense } = movementKinds(items2);
      const plannedOnly = items2.length > 0 && items2.every((item) => item.status === "previsto");
      const tone =
        income && expense
          ? "mixed"
          : income
            ? "income"
            : expense
              ? "expense"
              : "";
      const movement =
        tone === "mixed"
          ? "entrada e sa\xEDda"
          : tone === "income"
            ? "entrada"
            : tone === "expense"
              ? "sa\xEDda ou aporte"
              : "sem movimento";
      cells += `<button class="day ${tone} ${plannedOnly ? "planned-only" : ""} ${date === selected2 ? "selected" : ""} ${date === dateToday ? "today" : ""}" data-date="${date}" aria-pressed="${date === selected2}" aria-label="${day}${items2.length ? " " + items2.length + " item" + (items2.length > 1 ? "s" : "") : ""}, ${fmt(date)}; ${movement}${plannedOnly ? "; somente previstos" : ""}"><b>${day}</b>${tone ? `<span class="day-marker" aria-hidden="true">${tone === "mixed" ? "±" : tone === "income" ? "+" : "−"}</span>` : ""} <small>${items2.length ? items2.length + " item" + (items2.length > 1 ? "s" : "") : ""}</small></button>`;
    }
    let items = byDate.get(selected2) || [];
    const dayWindow = pageWindow(items, ctx.dayPage?.(), "day");
    const {realized: dayTotals, planned: plannedTotals, realizedNet, plannedNet} = dayMovementSummary(items);
    const dayNet = `<div class="day-net"><div><span>Movimento líquido realizado</span><strong class="${realizedNet < 0 ? "red" : realizedNet > 0 ? "green" : ""}" data-day-net="realizado">${formatCents(realizedNet)}</strong></div><div><span>Movimento líquido previsto</span><strong class="${plannedNet < 0 ? "red" : ""}" data-day-net="previsto">${formatCents(plannedNet)}</strong></div></div>`;
    const amounts = [["entrada","Entradas"],["saida","Saídas"],["investimento","Aportes"],["resgate","Resgates"]].map(([key,label])=>`<div data-day-total="${key}"><span>${label}</span><strong>${formatCents(dayTotals[key])}</strong><small>Previsto: ${formatCents(plannedTotals[key])}</small></div>`).join("");
    return `<div class="heading"><div><h1>Agenda financeira</h1><p>Toque em um dia para ver os movimentos.</p></div><button class="primary" id="new">${uiIcon("plus")} Agendar para ${fmt(selected2)}</button></div><div class="columns calendar-layout"><section class="panel"><div class="panel-head"><button id="prev" aria-label="M\xEAs anterior">${uiIcon("left")}</button><h2>${new Date(y, m - 1, 2).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2><button id="next" aria-label="Pr\xF3ximo m\xEAs">${uiIcon("right")}</button></div><div class="calendar-month-meta"><span>${realizedCount} realizados · ${plannedCount} previstos</span><button class="secondary" id="calendar-today" type="button">Hoje</button></div><div class="calendar-legend" aria-label="Legenda do calendário"><span><i class="legend-dot income" aria-hidden="true">+</i> Entrada ou resgate</span><span><i class="legend-dot expense" aria-hidden="true">−</i> Despesa ou aporte</span><span><i class="legend-dot mixed" aria-hidden="true">±</i> Ambos</span><span><i class="legend-dot planned-only" aria-hidden="true"></i> Só previstos</span></div><div class="calendar-grid">${names.map((n) => `<span class="weekday">${n}</span>`).join("")}${cells}</div></section><section class="panel calendar-preview"><h2>Detalhes do dia</h2><p>${fmt(selected2)} · ${items.length} ${items.length === 1 ? "movimento" : "movimentos"}</p>${dayNet}<div class="day-totals">${amounts}</div><button class="secondary" id="view-day">Abrir detalhes</button></section></div><dialog id="day-detail" aria-labelledby="day-detail-title"><div class="panel-head"><h2 id="day-detail-title">${fmt(selected2)}</h2><button id="close-day" class="secondary" aria-label="Fechar detalhes do dia">Fechar</button></div>${dayNet}<div class="day-totals">${amounts}</div><button class="primary" id="add-day">${uiIcon("plus")} Adicionar lançamento</button>${items.length ? list2(dayWindow.records) + dayWindow.pager : emptyState("Nenhum lançamento neste dia.", "Use Adicionar lançamento para registrar um movimento.", "agenda")}</dialog>`;
  }
  function limitRows(model) {
    const limitLine = (limit, spent, planned, label) => {
      const actual = formatCents(spent);
      const forecast = formatCents(planned);
      if (!limit)
        return `<p class="budget-no-limit">${actual} realizado · ${forecast} previsto · Sem teto configurado</p>`;
      const percent = budgetPercent(spent, limit);
      const realizedWidth = Math.min(100, spent / limit * 100);
      const forecastWidth = Math.min(100 - realizedWidth, planned / limit * 100);
      const state = spent > limit ? "Ultrapassado" : spent === limit ? "Atingido" : percent >= 75n ? "Atenção" : "Dentro do limite";
      const tone = spent >= limit ? "danger" : percent >= 75n ? "warning" : "safe";
      const remainder = spent > limit ? "Excedente" : "Restante";
      const projectedOver = planned > 0 && spent + planned > limit;
      return `<div class="budget-usage ${tone}">
        <div class="budget-usage-heading"><strong>${percent}% consumido</strong><span>${state}</span></div>
        <div class="budget-meter" role="meter" aria-label="${esc(label)}"
             aria-valuemin="0" aria-valuemax="100" aria-valuenow="${realizedWidth.toFixed(2)}"
             aria-valuetext="${percent}% consumido. ${actual} realizado de ${formatCents(limit)}. ${forecast} previsto.">
          <span class="budget-actual" style="width:${realizedWidth.toFixed(4)}%"></span>
          <span class="budget-forecast" style="width:${forecastWidth.toFixed(4)}%"></span>
        </div>
        <dl class="budget-values"><div class="budget-value-actual"><dt>Realizado</dt><dd>${actual}</dd></div><div class="budget-value-forecast"><dt>Previsto</dt><dd>${forecast}</dd></div>
          <div><dt>Teto</dt><dd>${formatCents(limit)}</dd></div><div><dt>${remainder}</dt><dd>${formatCents(Math.abs(limit - spent))}</dd></div></dl>
        ${projectedOver ? `<p class="budget-projection-warning">Previsão acima do teto em <strong>${formatCents(spent + planned - limit)}</strong>. Ainda não realizado.</p>` : ""}
      </div>`;
    };
    return model.rows
      .map(
        (row) => `<div class="limit-row"><strong>${esc(row.name)}</strong>
        <p>Mês civil</p>${limitLine(row.limit, row.spent, row.planned, `Limite mensal de ${row.name}`)}
        ${row.weekly ? `<p>Semana · ${fmt(model.first)} a ${fmt(model.last)}</p>${limitLine(row.weekly, row.weekSpent, row.weekPlanned, `Limite semanal de ${row.name}`)}` : ""}
        </div>`,
      )
      .join("");
  }
  // Mantém o editor atual e acrescenta um teto semanal opcional por categoria.
  function savedLimitRow(name, amount, weekly) {
    return `<label class="limit-editor-row">${esc(name)}<span class="inline-limit">
        <input data-limit="${esc(name)}" aria-label="Limite mensal para ${esc(name)}" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" value="${amount}" required>
        <input data-weekly-limit="${esc(name)}" aria-label="Limite semanal para ${esc(name)}" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" value="${weekly || ""}" placeholder="Sem limite semanal">
        <button type="button" data-remove-limit="${esc(name)}" aria-label="Tirar dos limites: ${esc(name)}">Tirar dos limites</button></span></label>`;
  }
  // Histórico por categoria inclui gastos mesmo após remover o limite.
  function budgetHistory({ months }) {
    const labels = [...months.keys()];
    const names = [
      ...new Set(
        [...months.values()].flatMap((entries) => [...entries.keys()]),
      ),
    ].sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (!names.length) return "<p>Nenhuma despesa no intervalo.</p>";
    return `<div class="report-table" role="region" aria-label="Histórico de gastos" tabindex="0"><table><thead><tr><th scope="col">Categoria</th>${labels.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>
        ${names.map((name) => `<tr><th scope="row">${esc(name)}</th>${labels.map((label) => `<td>${formatCents(months.get(label).get(name)?.spent ?? 0)}</td>`).join("")}</tr>`).join("")}
        </tbody></table></div>`;
  }
  function limitCategoryPicker(available) {
    const options = available
      .map((name) => `<option value="${esc(name)}">${esc(name)}</option>`)
      .join("");
    const emptyMessage = available.length
      ? "Escolha uma categoria"
      : "Todas as categorias j\xE1 est\xE3o no or\xE7amento";
    return `<label>Adicionar categoria ao or\xE7amento<select id="add-limit-category"><option value="">${emptyMessage}</option>${options}</select></label><button type="button" id="add-limit-row" class="secondary" ${available.length ? "" : "disabled"}>+ Incluir categoria</button>`;
  }
  function limits2() {
    const data2 = ctx.data();
    const model = budgetSnapshot(data2, today());
    const configured = data2.categories.filter((name) =>
      Object.hasOwn(data2.limits, name),
    );
    const available = data2.categories.filter(
      (name) => !Object.hasOwn(data2.limits, name),
    );
    const rows = configured
      .map((name) =>
        savedLimitRow(
          name,
          limitInCents(data2, name) / 100,
          (Object.hasOwn(data2.weeklyLimitCentsById || {}, data2.categoryIds?.[name]) ? data2.weeklyLimitCentsById[data2.categoryIds[name]] : 0) / 100,
        ),
      )
      .join("");
    const categoryRows = data2.categories
      .map(
        (name) =>
          `<div class="category-row"><strong>${esc(name)}</strong><div class="actions">${name !== "Outros" ? `<button type="button" data-rename="${esc(name)}">Renomear</button><button type="button" data-remove="${esc(name)}">Excluir</button>` : "<small>Categoria padr\xE3o</small>"}</div></div>`,
      )
      .join("");
    return `<div class="heading"><div><h1>Limites de gastos</h1><p>Defina quanto pode gastar por m\xEAs em cada categoria.</p></div></div><div class="columns"><section class="panel"><div class="panel-head"><h2>Limites mensal e semanal</h2></div><form id="limit-form">${rows}<div id="new-limit-rows"></div>${limitCategoryPicker(available)}<button class="primary save-all-limits">Salvar todos os limites</button></form></section><section class="panel"><h2>Acompanhamento do orçamento</h2>${limitRows(model) || emptyState("Nenhum limite configurado.", "Inclua uma categoria e salve o valor mensal ou semanal.", "limites")}<p class="hint">Contamos apenas despesas marcadas como realizadas. Valores previstos n\xE3o entram at\xE9 serem confirmados.</p></section></div><section class="panel"><h2>Despesas realizadas nos últimos três meses</h2>${budgetHistory(model)}</section><section class="panel categories-panel"><div class="panel-head"><h2>Categorias do aplicativo</h2></div><p class="hint">\u201CTirar dos limites\u201D mant\xE9m a categoria dispon\xEDvel nos lan\xE7amentos. Para apagar a categoria do aplicativo, use Excluir abaixo.</p><form id="add-category-form" class="inline-form"><label>Nova categoria<input name="name" maxlength="45" placeholder="Ex.: Academia" required></label><button class="primary">+ Criar categoria</button></form><div class="category-list">${categoryRows}</div><p class="hint">Categorias com lan\xE7amentos podem ser renomeadas. A exclus\xE3o s\xF3 \xE9 permitida quando n\xE3o h\xE1 hist\xF3rico.</p></section>`;
  }
  function diagnosticPage2() {
    const data2 = ctx.data();
    const backupState2 = ctx.backupState?.() || {};
    const checks =
      ctx.checks() ||
      exportLogs(data2, ctx.diskStatus(), null, backupState2, ctx.loadIssue?.())
        .checks;
    const report = exportLogs(
      data2,
      ctx.diskStatus(),
      checks,
      backupState2,
      ctx.loadIssue?.(),
    );
    const failures = checks.filter((c) => c.status === "fail").length;
    const warnings = checks.filter((c) => c.status === "info").length;
    const byModule = Object.groupBy
      ? Object.groupBy(checks, (c) => c.module)
      : checks.reduce((groups, c) => {
          var _a;
          return (
            (groups[(_a = c.module)] || (groups[_a] = [])).push(c),
            groups
          );
        }, {});
    return `<div class="heading"><div><p class="eyebrow">AJUDA</p><h1>Verificar aplicativo</h1><p>Use esta op\xE7\xE3o se algo n\xE3o estiver funcionando direito.</p></div>${ctx.settingsSection?.() === "diagnostico" ? '<button id="settings-back" class="secondary">\u2190 Voltar para Ajustes</button>' : ""}</div><section class="panel diagnostic-simple"><h2>${failures ? "Encontramos algo para conferir" : ctx.checks() ? "Nenhuma falha encontrada nas verificações executadas" : "Verificação inicial sem falhas"}</h2><p>${failures ? `${failures} problema(s) encontrado(s). Abra os detalhes ou baixe o relat\xF3rio para pedir ajuda.` : warnings ? "N\xE3o encontramos erros. Alguns recursos dependem do navegador ou de abrir o app pela internet." : "N\xE3o encontramos problemas."}</p><div class="actions diagnostic-actions"><button id="verify" class="secondary">Verificar novamente</button><button class="primary download-report" id="logs-report" data-download-logs><span class="download-icon" aria-hidden="true">\u2193</span><span class="download-label" data-idle-label="Baixar relat\xF3rio para suporte">Baixar relat\xF3rio para suporte</span></button></div></section><details class="diagnostic-details"><summary>Ver detalhes t\xE9cnicos</summary><p class="hint">Estas informa\xE7\xF5es ajudam no suporte. Voc\xEA n\xE3o precisa entend\xEA-las para usar o aplicativo.</p><div class="diagnostic-summary"><span>Verifica\xE7\xF5es conclu\xEDdas: <strong>${checks.filter((c) => c.status === "ok").length} de ${checks.length}</strong></span><span>Problemas: <strong>${failures}</strong></span><span>Avisos: <strong>${warnings}</strong></span><span>Registros t\xE9cnicos: <strong>${report.events.length}</strong></span></div><div class="diagnostic-groups">${Object.entries(
      byModule,
    )
      .map(
        ([name, group]) =>
          `<section class="panel"><h2>${esc(name)}</h2>${group.map((c) => `<div class="diagnostic-row"><span>${esc(c.id)}<small>${esc(c.detail)}</small></span><b class="${c.status === "ok" ? "green" : c.status === "fail" ? "red" : "blue"}">${c.status === "ok" ? "OK" : c.status === "fail" ? "Falha" : "Info"}</b></div>`).join("")}</section>`,
      )
      .join(
        "",
      )}</div><section class="panel diagnostic-history"><h2>Eventos recentes</h2>${
      report.events
        .slice(-12)
        .reverse()
        .map(
          (e) =>
            `<div class="diagnostic-row"><span><strong>${esc(e.module)}</strong> \xB7 ${esc(e.action)}<small>${new Date(e.time).toLocaleString("pt-BR")}</small></span><b class="${e.level === "error" ? "red" : "green"}">${esc(e.level)}</b></div>`,
        )
        .join("") || empty2("Nenhum evento ainda.")
    }</section><p class="hint">Os testes usam dados tempor\xE1rios. O relat\xF3rio n\xE3o inclui descri\xE7\xF5es, valores ou observa\xE7\xF5es das suas contas.</p></details>`;
  }
  function settings2(section = ctx.settingsSection?.()) {
    const data2 = ctx.data(),
      diskStatus2 = ctx.diskStatus(),
      backupState2 = ctx.backupState?.() || {};
    if (section === "diagnostico") return diagnosticPage2();
    const group = (id, label, description) =>
      `<details class="settings-group panel" id="settings-${id}" data-keep-open ${ctx.isOpen?.("settings-" + id) ? "open" : ""}>
        <summary id="settings-toggle-${id}"><span class="settings-icon">${uiIcon(({appearance:"appearance",notices:"notices",data:"wallet",system:"ajustes"})[id])}</span><span class="settings-label"><strong>${label}</strong><small>${description}</small></span><span class="settings-chevron" aria-hidden="true">${uiIcon("right")}</span></summary><div class="settings-group-content">`;
    return `<div class="heading"><div><h1>Ajustes</h1><p>Personalize o aplicativo e proteja seus dados.</p></div></div><div class="settings-groups">${group("appearance", "Aparência", "Tema e paleta de cores")}<label for="theme-picker">Cores do aplicativo<select id="theme-picker"><option value="auto" ${(data2.uiPreferences?.theme || "auto") === "auto" ? "selected" : ""}>Seguir o aparelho</option><option value="light" ${data2.uiPreferences?.theme === "light" ? "selected" : ""}>Claro</option><option value="dark" ${data2.uiPreferences?.theme === "dark" ? "selected" : ""}>Escuro</option></select></label><label for="palette-picker">Paleta<select id="palette-picker"><option value="">Padrão do aplicativo</option>${PALETTES.map((name) => `<option value="${name}" ${data2.uiPreferences?.palette === name ? "selected" : ""}>${name[0].toUpperCase() + name.slice(1)}</option>`).join("")}</select></label></div></details>${group("notices", "Avisos", "Limites, vencimentos e som")}<p class="hint">Os avisos aparecem dentro do aplicativo. O som fica desligado at\xE9 voc\xEA ativ\xE1-lo. Avisos podem n\xE3o chegar com o aplicativo fechado.</p><label class="switch-row"><input type="checkbox" id="alert-limits" data-alert-pref="limits" ${data2.alertPreferences?.limits !== false ? "checked" : ""}> Avisar sobre limites de gastos</label><label class="switch-row"><input type="checkbox" id="alert-due" data-alert-pref="due" ${data2.alertPreferences?.due !== false ? "checked" : ""}> Avisar sobre contas pr\xF3ximas ou vencidas</label><label class="switch-row"><input type="checkbox" id="alert-negative" data-alert-pref="negative" ${data2.alertPreferences?.negative !== false ? "checked" : ""}> Avisar quando o saldo previsto ficar negativo</label><label class="switch-row"><input type="checkbox" id="alert-sound" data-alert-pref="sound" ${data2.alertPreferences?.sound ? "checked" : ""}> Ativar som nos avisos</label><div class="actions"><button type="button" id="test-alert-sound">Testar som</button><button type="button" id="enable-system-notifications">Ativar notifica\xE7\xF5es do navegador</button></div></div></details>${group("data", "Dados e backup", "Arquivo vinculado, cópias e restauração")}<div class="columns"><section class="panel"><h2>Arquivo no dispositivo</h2><p>Vincule um arquivo JSON no Chrome ou Edge de computador para gravar uma c\xF3pia a cada altera\xE7\xE3o. Talvez seja necess\xE1rio autorizar novamente ap\xF3s fechar o navegador.</p><p><strong>Estado:</strong> ${esc(diskStatus2)}</p><p class="hint" id="last-file-backup">\xDAltima c\xF3pia em arquivo confirmada: ${backupState2.lastSuccessfulWriteAt ? new Date(backupState2.lastSuccessfulWriteAt).toLocaleString("pt-BR") : "ainda n\xE3o confirmada"}.</p><p class="hint">${backupState2.permissionExpired ? "A permiss\xE3o expirou. Vincule o arquivo novamente." : backupState2.lastError ? "A \xFAltima grava\xE7\xE3o falhou. Tente vincular novamente." : backupState2.linked ? "Arquivo vinculado neste navegador." : "Nenhum arquivo vinculado."}</p><button id="link-file" class="primary">${backupState2.permissionExpired ? "Autorizar arquivo novamente" : "Vincular arquivo para backup autom\xE1tico"}</button><p class="hint">Em celulares ou navegadores sem acesso a arquivos, use o backup manual. O aplicativo continua salvando automaticamente no navegador.</p></section><section class="panel"><h2>Backup manual</h2><p>Guarde uma c\xF3pia fora do navegador e restaure quando precisar.</p><div class="actions"><button id="export">Baixar backup</button><button id="import">Restaurar backup</button><button id="export-encrypted">Baixar backup com senha</button><input id="import-file" aria-label="Selecionar backup JSON" type="file" accept=".json,application/json" hidden></div><p class="hint">\xDAltima altera\xE7\xE3o: ${data2.updatedAt ? new Date(data2.updatedAt).toLocaleString("pt-BR") : "nenhuma"}.</p><details class="backup-advanced" id="settings-backup-advanced" data-keep-open ${ctx.isOpen?.("settings-backup-advanced") ? "open" : ""}><summary>Outras opções de backup</summary><div class="actions"><button class="secondary" id="history-backup">Baixar versão anterior</button><button class="secondary" id="export-verified">Baixar backup verificado</button>${!ctx.loadIssue?.() && storageMode === "legacy-file" && getQuarantinedData() !== null ? '<button class="secondary" id="download-retained-copy">Baixar cópia original preservada</button><p class="hint">A cópia pode conter dados pessoais e não tem senha.</p>' : ""}</div></details><p class="hint">O backup comum não tem senha. Para proteção adicional, use o backup protegido; sem a senha não será possível restaurá-lo.</p></section></div></div></details>${group("system", "Sistema e suporte", "Versão, atualização e diagnóstico")}<div class="columns"><section class="panel"><h2>Sobre o aplicativo</h2><p>Versão ${APP_VERSION}</p><button class="secondary" id="check-update">Verificar atualização</button></section><section class="panel"><h2>Ajuda e verifica\xE7\xE3o</h2><p>Se algo parecer errado, fa\xE7a uma verifica\xE7\xE3o. O relat\xF3rio t\xE9cnico n\xE3o mostra descri\xE7\xF5es nem valores das suas contas.</p><button class="primary" id="open-diagnostics">Verificar aplicativo</button></section></div></div></details></div>`;
  }
  function form2() {
    const data2 = ctx.data(),
      editId2 = ctx.editId(),
      selected2 = ctx.editorDate?.() || ctx.selected();
    let i = data2.items.find((x) => x.id === editId2);
    const canSchedule = !i;
    const defaultStatus =
      i?.status || (selected2 > today() ? "previsto" : "realizado");
    return `<form id="entry-form"><div class="panel-head"><h2 id="editor-title">${i ? "Editar lan\xE7amento" : "Novo lan\xE7amento"}</h2><button type="button" id="close" aria-label="Fechar">\u2715</button></div>${i?.installment || i?.recurringId ? `<p class="hint">Por padrão, a edição vale somente para este lançamento.</p>` : ""}<label>Descri\xE7\xE3o<input name="title" maxlength="100" required value="${esc(i?.title || "")}" placeholder="Ex.: Compra do mercado"></label><div class="form-grid"><label>Tipo<select name="type"><option value="entrada" ${i?.type === "entrada" ? "selected" : ""}>Entrada</option><option value="saida" ${i?.type === "saida" || !i ? "selected" : ""}>Sa\xEDda</option><option value="investimento" ${i?.type === "investimento" ? "selected" : ""}>Aporte</option></select></label><label>Valor (R$)<input name="amount" type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" required value="${i ? (i.cents / 100).toFixed(2) : ""}"></label><label>Data<input name="date" type="date" required value="${i?.date || selected2 || today()}"></label><label>Situa\xE7\xE3o<select name="status"><option value="realizado" ${defaultStatus === "realizado" ? "selected" : ""}>Realizado</option><option value="previsto" ${defaultStatus === "previsto" ? "selected" : ""}>Previsto</option></select></label></div><div class="category-picker"><label>Categoria<select name="category">${data2.categories.map((name) => `<option value="${esc(name)}" ${i?.category === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label><button type="button" id="edit-categories" class="secondary" aria-expanded="false">Editar categorias</button></div><fieldset class="schedule-options" ${!canSchedule ? "hidden" : ""}><legend>Repeti\xE7\xE3o e parcelas (opcional)</legend><label><input type="checkbox" name="recurring" id="recurring-monthly" ${i?.recurringId ? "disabled" : ""}> Repetir todo m\xEAs</label><small>Cria previs\xF5es mensais; n\xE3o altera o saldo at\xE9 confirmar.</small><label>Compra parcelada<input type="number" name="installments" min="1" max="60" value="1" ${i?.installment ? "disabled" : ""}></label><small>Se parcelar, informe o valor de cada parcela; a data acima ser\xE1 da primeira.</small></fieldset><div id="category-tools" class="category-tools" hidden><label>Nome da categoria<input id="category-name" maxlength="45" placeholder="Ex.: Academia"></label><div class="actions"><button type="button" id="category-add">+ Criar</button><button type="button" id="category-rename">Renomear selecionada</button><button type="button" id="category-remove">Excluir selecionada</button></div><small>Ao renomear, o hist\xF3rico e os limites acompanham a categoria.</small></div>${i?.recurringId && i.status === "previsto" && !data2.recurring.find((s) => s.id === i.recurringId)?.endedAt ? `<label>Aplicar alterações<select name="scope"><option value="one">Somente esta ocorrência</option><option value="future">Esta e próximas previsões</option><option value="all">Toda a série (previsões)</option></select></label><p class="hint">A edição da série preserva realizados e previsões personalizadas; data e situação só podem mudar individualmente.</p>` : ""}<label>Observa\xE7\xF5es<textarea name="notes" maxlength="500" rows="2">${esc(i?.notes || "")}</textarea></label><div class="actions">${i ? '<button type="button" class="delete" id="delete">Excluir</button>' : ""}<button class="primary">Salvar lan\xE7amento</button></div></form>`;
  }
  return {
    nav: nav2,
    summary: summary2,
    list: list2,
    empty: empty2,
    entries: entries2,
    calendar: calendar2,
    limitRows,
    limits: limits2,
    diagnosticPage: diagnosticPage2,
    settings: settings2,
    form: form2,
  };
}

function bindDiagnosticActions(ctx) {
  document
    .querySelector("#verify")
    ?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.classList.add("busy");
      button.textContent = "Verificando\u2026";
      const started = performance.now();
      log("diagnostico", "scan_started");
      try {
        const checks = await auditAsync(
          ctx.data(),
          ctx.diskStatus(),
          ctx.auditOptions(),
        );
        ctx.setChecks(checks);
        log("diagnostico", "scan_completed", "info", {
          checks: checks.length,
          failures: checks.filter((check2) => check2.status === "fail").length,
          durationMs: Math.round(performance.now() - started),
        });
        ctx.render();
      } catch (error) {
        log("diagnostico", "scan_failed", "error", { message: error.message });
        ctx.toast("Falha no diagn\xF3stico: " + error.message);
        button.disabled = false;
        button.classList.remove("busy");
        button.textContent = "\u21BB Verificar tudo";
      }
    });
  document.querySelectorAll("[data-download-logs]").forEach((button) => {
    button.addEventListener("click", async () => {
      const label = button.querySelector(".download-label");
      const idleLabel =
        label?.dataset.idleLabel || label?.textContent || "Baixar JSON";
      button.disabled = true;
      button.classList.add("busy");
      if (label) label.textContent = "Gerando relat\xF3rio\u2026";
      const started = performance.now();
      log("diagnostico", "report_started");
      try {
        const checks = await auditAsync(
          ctx.data(),
          ctx.diskStatus(),
          ctx.auditOptions(),
        );
        ctx.setChecks(checks);
        const payload = exportLogs(
          ctx.data(),
          ctx.diskStatus(),
          checks,
          ctx.backupState?.() || {},
          ctx.auditOptions().loadIssue,
        );
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(payload, null, 2)], {
            type: "application/json",
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 450));
        const link = document.createElement("a");
        link.href = url;
        link.download = `contas-em-dia-diagnostico-${ctx.today()}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1e4);
        log("diagnostico", "report_downloaded", "info", {
          checks: checks.length,
          durationMs: Math.round(performance.now() - started),
        });
        button.classList.remove("busy");
        button.classList.add("done");
        if (label) label.textContent = "Relat\xF3rio baixado";
        ctx.toast("Relat\xF3rio JSON gerado");
      } catch (error) {
        log("diagnostico", "report_failed", "error", {
          message: error.message,
        });
        if (label) label.textContent = "Tentar novamente";
        ctx.toast("Falha ao gerar relat\xF3rio: " + error.message);
      } finally {
        button.disabled = false;
        setTimeout(() => {
          button.classList.remove("busy", "done");
          if (label) label.textContent = idleLabel;
        }, 1800);
      }
    });
  });
}

function refreshSelect(select, categories, selected2) {
  select.replaceChildren(...categories.map((name) => new Option(name, name)));
  select.value = selected2;
}
function bindCategoryPicker(ctx) {
  const select = document.querySelector('#entry-form [name="category"]');
  const tools = document.querySelector("#category-tools");
  const input = document.querySelector("#category-name");
  const toggle = document.querySelector("#edit-categories");
  toggle.onclick = () => {
    tools.hidden = !tools.hidden;
    toggle.setAttribute("aria-expanded", String(!tools.hidden));
    if (!tools.hidden) input.focus();
  };
  async function change(action, callback) {
    try {
      const draft = structuredClone(ctx.data());
      const selected2 = callback(draft);
      if (!(await ctx.store(false, draft))) return;
      refreshSelect(select, ctx.data().categories, selected2);
      ctx.onChanged();
      input.value = "";
      log("categorias", action);
      ctx.toast("Categoria atualizada");
    } catch (error) {
      log("categorias", "change_failed", "warning", { message: error.message });
      ctx.toast(error.message);
    }
  }
  document.querySelector("#category-add").onclick = () =>
    change("created", (draft) => addCategory(draft, input.value));
  document.querySelector("#category-rename").onclick = () =>
    change("renamed", (draft) =>
      renameCategory(draft, select.value, input.value),
    );
  document.querySelector("#category-remove").onclick = () => {
    const name = select.value;
    if (!confirm(`Excluir a categoria ${name}?`)) return;
    change("removed", (draft) => {
      removeCategory(draft, name);
      return "Outros";
    });
  };
}
function bindBudgetEditor(ctx) {
  const data2 = () => ctx.data();
  document.querySelector("#add-limit-row")?.addEventListener("click", () => {
    const select = document.querySelector("#add-limit-category");
    const name = select.value;
    if (!name) return ctx.toast("Escolha uma categoria para incluir");
    const host = document.querySelector("#new-limit-rows");
    const label = document.createElement("label");
    const wrapper = document.createElement("span");
    const input = document.createElement("input");
    const remove = document.createElement("button");
    label.className = "new-limit-row";
    wrapper.className = "inline-limit";
    input.type = "number";
    input.min = "0";
    input.max = "999999999";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.placeholder = "Sem limite";
    input.dataset.newLimit = name;
    input.setAttribute("aria-label", `Limite mensal para ${name}`);
    remove.type = "button";
    remove.dataset.removeLimit = name;
    remove.textContent = "Remover";
    label.append(document.createTextNode(name), wrapper);
    const weeklyInput = input.cloneNode();
    delete weeklyInput.dataset.newLimit;
    weeklyInput.dataset.weeklyLimit = name;
    weeklyInput.setAttribute("aria-label", `Limite semanal para ${name}`);
    weeklyInput.placeholder = "Sem limite semanal";
    wrapper.append(input, weeklyInput, remove);
    host.append(label);
    [...select.options].find((option) => option.value === name)?.remove();
    select.value = "";
    document.querySelector("#add-limit-row").disabled =
      select.options.length <= 1;
    input.focus();
  });
  document.querySelector("#limit-form")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-limit]");
    if (!button) return;
    const name = button.dataset.removeLimit;
    button.closest("label").remove();
    const select = document.querySelector("#add-limit-category");
    if (![...select.options].some((option) => option.value === name))
      select.add(new Option(name, name));
    select.value = "";
    document.querySelector("#add-limit-row").disabled = false;
  });
  document
    .querySelector("#limit-form")
    ?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const draft = structuredClone(data2());
      try {
        const form2 = event.currentTarget;
        const retainedLimits = new Set(
          [...form2.querySelectorAll("[data-limit]")].map(
            (input) => input.dataset.limit,
          ),
        );
        for (const name of Object.keys(draft.limits))
          if (!retainedLimits.has(name)) removeLimit(draft, name);
        for (const input of event.currentTarget.querySelectorAll(
          "[data-limit]",
        ))
          setLimit(draft, input.dataset.limit, input.value);
        for (const input of event.currentTarget.querySelectorAll(
          "[data-new-limit]",
        ))
          setLimit(draft, input.dataset.newLimit, input.value || "0");
        for (const input of form2.querySelectorAll("[data-weekly-limit]"))
          weeklyLimit(draft, input.dataset.weeklyLimit, input.value);
        if (!(await ctx.store(true, draft)))
          throw Error(
            "N\xE3o foi poss\xEDvel salvar. Confira o armazenamento e tente novamente.",
          );
        log("limites", "all_saved", "info", {
          categories: Object.keys(data2().limits).length,
        });
        ctx.toast("Todos os limites foram salvos");
      } catch (error) {
        log("limites", "save_failed", "error", { message: error.message });
        ctx.toast(error.message);
      }
    });
  document
    .querySelector("#add-category-form")
    ?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (ctx.canChangeCategory && !ctx.canChangeCategory()) return;
      try {
        const draft = structuredClone(data2());
        const name = addCategory(
          draft,
          new FormData(event.currentTarget).get("name"),
        );
        log("categorias", "created");
        if (await ctx.store(true, draft)) ctx.toast(`Categoria ${name} criada`);
      } catch (error) {
        ctx.toast(error.message);
      }
    });
  document.querySelectorAll("[data-rename]").forEach(
    (button) =>
      (button.onclick = async () => {
        if (ctx.canChangeCategory && !ctx.canChangeCategory()) return;
        const oldName = button.dataset.rename;
        const name = prompt("Novo nome da categoria:", oldName);
        if (name === null) return;
        try {
          const draft = structuredClone(data2());
          renameCategory(draft, oldName, name);
          log("categorias", "renamed");
          if (await ctx.store(true, draft))
            ctx.toast("Categoria renomeada e hist\xF3rico atualizado");
        } catch (error) {
          ctx.toast(error.message);
        }
      }),
  );
  document.querySelectorAll("[data-remove]").forEach(
    (button) =>
      (button.onclick = async () => {
        if (ctx.canChangeCategory && !ctx.canChangeCategory()) return;
        const name = button.dataset.remove;
        if (!confirm(`Excluir a categoria ${name}?`)) return;
        try {
          const draft = structuredClone(data2());
          removeCategory(draft, name);
          log("categorias", "removed");
          if (await ctx.store(true, draft)) ctx.toast("Categoria exclu\xEDda");
        } catch (error) {
          ctx.toast(error.message);
        }
      }),
  );
}

