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
      ? `<div class="actions"><button data-${kind}-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Anterior</button><span role="status">Página ${page + 1} de ${pages} (${records.length} registros)</span><button data-${kind}-page="${page + 1}" ${page + 1 >= pages ? "disabled" : ""}>Próxima</button></div>`
      : "";
  return { records: records.slice(page * 50, page * 50 + 50), pager };
}
function createViews(ctx) {
  function nav2() {
    const tab2 = ctx.tab();
    return `<nav aria-label="Navega\xE7\xE3o principal">${[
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
          `<button data-tab="${id}" class="${tab2 === id ? "active" : ""}" ${tab2 === id ? 'aria-current="page"' : ""}>${label}</button>`,
      )
      .join("")}</nav>`;
  }
  function summary2() {
    const data2 = ctx.data();
    let m = month(),
      planned = data2.items
        .filter((i) => i.status === "previsto" && i.date >= today())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 5);
    const projectionDate = ctx.forecastDate?.() || today();
    const totals = financialSnapshot(data2, today(), m, projectionDate);
    const alerts = ctx.alerts?.() || [];
    const alertPage = Math.max(
      0,
      Math.min(ctx.alertPage?.() || 0, Math.ceil(alerts.length / 50) - 1),
    );
    const alertPager =
      alerts.length > 50
        ? `<div class="actions"><button data-alert-page="${alertPage - 1}" ${alertPage === 0 ? "disabled" : ""}>Anterior</button><span role="status">Página ${alertPage + 1} de ${Math.ceil(alerts.length / 50)} (${alerts.length} avisos)</span><button data-alert-page="${alertPage + 1}" ${alertPage + 1 >= Math.ceil(alerts.length / 50) ? "disabled" : ""}>Próxima</button></div>`
        : "";
    const balanceCards = `<section class="balance-grid"><article class="card highlight"><span>Saldo dispon\xEDvel hoje</span><strong>${formatCents(totals.available)}</strong><small>Inclui movimentos realizados de caixa</small></article><article class="card forecast-card"><label for="projection-date">Saldo previsto at\xE9 esta data</label><input id="projection-date" type="date" value="${projectionDate}" min="${today()}" max="9999-12-31"><strong>${formatCents(totals.projected)}</strong><small>Inclui lan\xE7amentos previstos. Eles ainda n\xE3o foram realizados.</small></article></section><section class="month-cards" aria-label="Resumo do m\xEAs"><article class="card"><span>Entradas do m\xEAs</span><strong class="green">${formatCents(totals.entrada)}</strong><small>Recebimentos confirmados</small></article><article class="card"><span>Sa\xEDdas do m\xEAs</span><strong class="red">${formatCents(totals.saida)}</strong><small>Despesas pagas</small></article><article class="card"><span>Aportes no m\xEAs</span><strong class="blue">${formatCents(totals.investimento)}</strong><small>Valores separados para investir</small></article></section>${totals.resgate ? `<p>Resgates no mês <strong>${formatCents(totals.resgate)}</strong></p>` : ""}`;
    return `<div class="heading"><div><p class="eyebrow">VIS\xC3O GERAL</p><h1>Ol\xE1, vamos cuidar das contas.</h1><p>Veja o saldo de hoje e como ele pode ficar com os compromissos previstos.</p></div><button class="primary" id="new">+ Novo lan\xE7amento</button></div>${
      alerts.length
        ? `<section class="panel alert-panel" aria-live="polite"><h2>Para ficar em dia</h2>${alerts
            .slice(alertPage * 50, alertPage * 50 + 50)
            .map((alert) => `<p>${esc(alert.message)}</p>`)
            .join("")}${alertPager}</section>`
        : ""
    }${balanceCards}<div class="columns"><section class="panel"><div class="panel-head"><h2>Pr\xF3ximos compromissos</h2><button data-tab="agenda">Ver agenda \u2192</button></div>${planned.length ? list2(planned) : empty2("Nenhum lan\xE7amento previsto. Adicione receitas ou contas futuras.")}</section><section class="panel"><div class="panel-head"><h2>Limites do m\xEAs</h2><button data-tab="limites">Ajustar \u2192</button></div><div id="limits-summary">${limitRows() || empty2("Nenhum limite configurado. Adicione em Limites.")}</div></section></div>`;
  }
  function list2(items) {
    return `<div class="item-list">${items.map((i) => `<div class="item"><div class="symbol ${i.type}">${i.type === "entrada" ? "\u2197" : i.type === "saida" ? "\u2198" : "\u25C6"}</div><div class="item-info"><strong>${esc(i.title)}${i.installment ? ` \xB7 Parcela ${i.installment.index} de ${i.installment.total}` : ""}</strong><small>${fmt(i.date)} \xB7 ${esc(i.category || i.type)} \xB7 ${i.status === "previsto" ? "Previsto" : "Realizado"}</small>${i.installment && i.status === "previsto" ? `<button data-cancel-installments="${esc(i.installment.groupId)}" class="link-button">Cancelar parcelas futuras</button>` : ""}</div><strong class="amount ${i.type}">${i.type === "entrada" ? "+" : "\u2212"} ${formatCents(i.cents)}</strong><button class="icon-button" data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.title)}">\u270E</button></div>`).join("")}</div>`;
  }
  function empty2(s) {
    return `<p class="empty">${s}</p>`;
  }
  function entries2() {
    const data2 = ctx.data();
    const filter = ctx.entryFilter?.() || "todos";
    let sorted = [...data2.items]
      .filter(
        (item) =>
          filter === "todos" ||
          item.type === filter ||
          (filter === "previsto" && item.status === "previsto"),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    const page = Math.max(
      0,
      Math.min(ctx.entryPage?.() || 0, Math.ceil(sorted.length / 50) - 1),
    );
    const pager =
      sorted.length > 50
        ? `<div class="actions"><button data-entry-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Anterior</button><span>Página ${page + 1} de ${Math.ceil(sorted.length / 50)}</span><button data-entry-page="${page + 1}" ${page + 1 >= Math.ceil(sorted.length / 50) ? "disabled" : ""}>Próxima</button></div>`
        : "";
    const seriesWindow = pageWindow(
      data2.recurring || [],
      ctx.seriesPage?.(),
      "series",
    );
    const series = seriesWindow.records
      .map(
        (s) =>
          `<div class="item"><div class="item-info"><strong>${esc(s.title)}</strong><small>Todo m\xEAs \xB7 ${s.paused ? "Pausada" : s.endedAt ? "Encerrada" : "Ativa"}</small></div><div class="actions"><button data-recurring="${esc(s.id)}" data-action="${s.paused ? "resume" : "pause"}" ${s.endedAt ? "disabled" : ""}>${s.paused ? "Retomar" : "Pausar"}</button><button data-recurring="${esc(s.id)}" data-action="end" ${s.endedAt ? "disabled" : ""}>Encerrar</button></div></div>`,
      )
      .join("");
    return `<div class="heading"><div><p class="eyebrow">REGISTROS</p><h1>Lan\xE7amentos</h1><p>Entradas, despesas e aportes em um s\xF3 lugar.</p></div><button class="primary" id="new">+ Novo lan\xE7amento</button></div><section class="panel"><div class="panel-head"><h2>Hist\xF3rico</h2><select id="filter" aria-label="Filtrar lan\xE7amentos"><option value="todos" ${filter === "todos" ? "selected" : ""}>Todos</option><option value="entrada" ${filter === "entrada" ? "selected" : ""}>Entradas</option><option value="saida" ${filter === "saida" ? "selected" : ""}>Sa\xEDdas</option><option value="investimento" ${filter === "investimento" ? "selected" : ""}>Aportes</option><option value="previsto" ${filter === "previsto" ? "selected" : ""}>Previstos</option></select></div><div id="records">${sorted.length ? list2(sorted.slice(page * 50, page * 50 + 50)) + pager : empty2(filter === "todos" ? "Ainda n\xE3o h\xE1 lan\xE7amentos." : "Nenhum lan\xE7amento encontrado.")}</div></section><section class="panel"><h2>Contas que se repetem</h2><p class="hint">As recorr\xEAncias criam previs\xF5es mensais. Voc\xEA pode pausar, retomar ou encerrar sem apagar o que j\xE1 foi realizado.</p>${(series && series + seriesWindow.pager) || empty2("Nenhuma recorr\xEAncia cadastrada.")}</section>`;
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
    const byDate = new Map();
    for (const item of data2.items)
      if (item.date.startsWith(viewMonth2)) {
        if (!byDate.has(item.date)) byDate.set(item.date, []);
        byDate.get(item.date).push(item);
      }
    for (let day = 1; day <= days; day++) {
      const date = `${viewMonth2}-${String(day).padStart(2, "0")}`;
      const items2 = byDate.get(date) || [];
      const { income, expense } = movementKinds(items2);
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
      cells += `<button class="day ${tone} ${date === selected2 ? "selected" : ""} ${date === today() ? "today" : ""}" data-date="${date}" aria-pressed="${date === selected2}" aria-label="${day}${items2.length ? " " + items2.length + " item" + (items2.length > 1 ? "s" : "") : ""}, ${fmt(date)}; ${movement}"><b>${day}</b> <small>${items2.length ? items2.length + " item" + (items2.length > 1 ? "s" : "") : ""}</small></button>`;
    }
    let items = byDate.get(selected2) || [];
    const dayWindow = pageWindow(items, ctx.dayPage?.(), "day");
    return `<div class="heading"><div><p class="eyebrow">PLANEJE SEUS DIAS</p><h1>Agenda financeira</h1><p>Verde: entrada \xB7 vermelho: sa\xEDda ou aporte \xB7 meio a meio: ambos.</p></div><button class="primary" id="new">+ Agendar para ${fmt(selected2)}</button></div><div class="columns calendar-layout"><section class="panel"><div class="panel-head"><button id="prev" aria-label="M\xEAs anterior">\u2039</button><h2>${new Date(y, m - 1, 2).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2><button id="next" aria-label="Pr\xF3ximo m\xEAs">\u203A</button></div><div class="calendar-grid">${names.map((n) => `<span class="weekday">${n}</span>`).join("")}${cells}</div></section><section class="panel"><div class="panel-head"><h2>${fmt(selected2)}</h2><button id="add-day">+ Adicionar</button></div>${items.length ? list2(dayWindow.records) + dayWindow.pager : empty2("Nada agendado neste dia.")}</section></div>`;
  }
  function limitRows() {
    const data2 = ctx.data();
    const model = budgetSnapshot(data2, today());
    const limitLine = (limit, spent, planned) => {
      const percent = limit
        ? Number((BigInt(spent) * 100n) / BigInt(limit))
        : 0;
      return `<div class="spread"><span>${formatCents(spent)} realizado · ${formatCents(planned)} previsto</span><span>${limit ? formatCents(limit) : "Sem limite"}</span></div>
          <div class="track"><div class="fill ${percent >= 100 ? "danger" : percent >= 75 ? "warning" : ""}" style="width:${Math.min(percent, 100)}%"></div></div>
          <small>${limit ? `${percent}% consumido · Restante ${formatCents(limit - spent)}` : "Sem teto configurado"}</small>`;
    };
    return model.rows
      .map(
        (row) => `<div class="limit-row"><strong>${esc(row.name)}</strong>
        <p>Mês civil</p>${limitLine(row.limit, row.spent, row.planned)}
        ${row.weekly ? `<p>Semana · ${fmt(model.first)} a ${fmt(model.last)}</p>${limitLine(row.weekly, row.weekSpent, row.weekPlanned)}` : ""}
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
  function budgetHistory(data) {
    const { months } = budgetSnapshot(data, today());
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
          (data2.weeklyLimitCentsById?.[data2.categoryIds?.[name]] ?? 0) / 100,
        ),
      )
      .join("");
    const categoryRows = data2.categories
      .map(
        (name) =>
          `<div class="category-row"><strong>${esc(name)}</strong><div class="actions">${name !== "Outros" ? `<button type="button" data-rename="${esc(name)}">Renomear</button><button type="button" data-remove="${esc(name)}">Excluir</button>` : "<small>Categoria padr\xE3o</small>"}</div></div>`,
      )
      .join("");
    return `<div class="heading"><div><p class="eyebrow">OR\xC7AMENTO</p><h1>Limites de gastos</h1><p>Defina quanto pode gastar por m\xEAs em cada categoria.</p></div></div><div class="columns"><section class="panel"><div class="panel-head"><h2>Limites mensal e semanal</h2></div><form id="limit-form">${rows}<div id="new-limit-rows"></div>${limitCategoryPicker(available)}<button class="primary save-all-limits">Salvar todos os limites</button></form></section><section class="panel"><h2>Acompanhamento do orçamento</h2>${limitRows()}<p class="hint">Contamos apenas despesas marcadas como realizadas. Valores previstos n\xE3o entram at\xE9 serem confirmados.</p></section></div><section class="panel"><h2>Despesas realizadas nos últimos três meses</h2>${budgetHistory(data2)}</section><section class="panel categories-panel"><div class="panel-head"><h2>Categorias do aplicativo</h2></div><p class="hint">\u201CTirar dos limites\u201D mant\xE9m a categoria dispon\xEDvel nos lan\xE7amentos. Para apagar a categoria do aplicativo, use Excluir abaixo.</p><form id="add-category-form" class="inline-form"><label>Nova categoria<input name="name" maxlength="45" placeholder="Ex.: Academia" required></label><button class="primary">+ Criar categoria</button></form><div class="category-list">${categoryRows}</div><p class="hint">Categorias com lan\xE7amentos podem ser renomeadas. A exclus\xE3o s\xF3 \xE9 permitida quando n\xE3o h\xE1 hist\xF3rico.</p></section>`;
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
    return `<div class="heading"><div><p class="eyebrow">AJUDA</p><h1>Verificar aplicativo</h1><p>Use esta op\xE7\xE3o se algo n\xE3o estiver funcionando direito.</p></div>${ctx.settingsSection?.() === "diagnostico" ? '<button id="settings-back" class="secondary">\u2190 Voltar para Ajustes</button>' : ""}</div><section class="panel diagnostic-simple"><h2>${failures ? "Encontramos algo para conferir" : "Nenhuma falha encontrada nas verificações executadas"}</h2><p>${failures ? `${failures} problema(s) encontrado(s). Abra os detalhes ou baixe o relat\xF3rio para pedir ajuda.` : warnings ? "N\xE3o encontramos erros. Alguns recursos dependem do navegador ou de abrir o app pela internet." : "N\xE3o encontramos problemas."}</p><div class="actions diagnostic-actions"><button id="verify" class="secondary">Verificar novamente</button><button class="primary download-report" id="logs-report" data-download-logs><span class="download-icon" aria-hidden="true">\u2193</span><span class="download-label" data-idle-label="Baixar relat\xF3rio para suporte">Baixar relat\xF3rio para suporte</span></button></div></section><details class="diagnostic-details"><summary>Ver detalhes t\xE9cnicos</summary><p class="hint">Estas informa\xE7\xF5es ajudam no suporte. Voc\xEA n\xE3o precisa entend\xEA-las para usar o aplicativo.</p><div class="diagnostic-summary"><span>Verifica\xE7\xF5es conclu\xEDdas: <strong>${checks.filter((c) => c.status === "ok").length} de ${checks.length}</strong></span><span>Problemas: <strong>${failures}</strong></span><span>Avisos: <strong>${warnings}</strong></span><span>Registros t\xE9cnicos: <strong>${report.events.length}</strong></span></div><div class="diagnostic-groups">${Object.entries(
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
    return `<div class="heading"><div><p class="eyebrow">SEUS DADOS</p><h1>Ajustes</h1><p>Vers\xE3o ${APP_VERSION} \xB7 ${APP_BUILD}</p></div></div><div class="columns"><section class="panel"><h2>Arquivo no dispositivo</h2><p>Vincule um arquivo JSON no Chrome ou Edge de computador para gravar uma c\xF3pia a cada altera\xE7\xE3o. Talvez seja necess\xE1rio autorizar novamente ap\xF3s fechar o navegador.</p><p><strong>Estado:</strong> ${esc(diskStatus2)}</p><p class="hint" id="last-file-backup">\xDAltima c\xF3pia em arquivo confirmada: ${backupState2.lastSuccessfulWriteAt ? new Date(backupState2.lastSuccessfulWriteAt).toLocaleString("pt-BR") : "ainda n\xE3o confirmada"}.</p><p class="hint">${backupState2.permissionExpired ? "A permiss\xE3o expirou. Vincule o arquivo novamente." : backupState2.lastError ? "A \xFAltima grava\xE7\xE3o falhou. Tente vincular novamente." : backupState2.linked ? "Arquivo vinculado neste navegador." : "Nenhum arquivo vinculado."}</p><button id="link-file" class="primary">${backupState2.permissionExpired ? "Autorizar arquivo novamente" : "Vincular arquivo para backup autom\xE1tico"}</button><p class="hint">Em celulares ou navegadores sem acesso a arquivos, use o backup manual. O aplicativo continua salvando automaticamente no navegador.</p></section><section class="panel"><h2>Backup manual</h2><p>Armazenamento: ${storageMode === "indexeddb" ? "IndexedDB transacional por registro" : "Modo arquivo local (legado)"}</p><button class="secondary" id="history-backup">Baixar versão anterior</button><button class="secondary" id="check-update">Verificar atualização</button><p>Guarde uma c\xF3pia fora do navegador e restaure quando precisar.</p><div class="actions"><button id="export">Baixar JSON compatível</button><button id="export-verified">Baixar JSON verificado</button><button id="import">Importar JSON</button><button id="export-encrypted">Baixar JSON protegido</button><input id="import-file" aria-label="Selecionar backup JSON" type="file" accept=".json,application/json" hidden></div><p class="hint">\xDAltima altera\xE7\xE3o: ${data2.updatedAt ? new Date(data2.updatedAt).toLocaleString("pt-BR") : "nenhuma"}.</p><p class="hint">O JSON comum não tem senha. Para proteção adicional, use o backup protegido; sem a senha não será possível restaurá-lo.</p></section></div><section class="panel"><h2>Apar\xEAncia</h2><label for="theme-picker">Cores do aplicativo<select id="theme-picker"><option value="auto" ${(data2.uiPreferences?.theme || "auto") === "auto" ? "selected" : ""}>Seguir o aparelho</option><option value="light" ${data2.uiPreferences?.theme === "light" ? "selected" : ""}>Claro</option><option value="dark" ${data2.uiPreferences?.theme === "dark" ? "selected" : ""}>Escuro</option></select></label><label for="palette-picker">Paleta<select id="palette-picker"><option value="">Padrão do aplicativo</option>${PALETTES.map((name) => `<option value="${name}" ${data2.uiPreferences?.palette === name ? "selected" : ""}>${name[0].toUpperCase() + name.slice(1)}</option>`).join("")}</select></label></section><section class="panel"><h2>Ajuda e verifica\xE7\xE3o</h2><p>Se algo parecer errado, fa\xE7a uma verifica\xE7\xE3o. O relat\xF3rio t\xE9cnico n\xE3o mostra descri\xE7\xF5es nem valores das suas contas.</p><button class="primary" id="open-diagnostics">Verificar aplicativo</button></section><section class="panel"><h2>Avisos do aplicativo</h2><p class="hint">Os avisos aparecem dentro do aplicativo. O som fica desligado at\xE9 voc\xEA ativ\xE1-lo. Avisos podem n\xE3o chegar com o aplicativo fechado.</p><label class="switch-row"><input type="checkbox" id="alert-limits" data-alert-pref="limits" ${data2.alertPreferences?.limits !== false ? "checked" : ""}> Avisar sobre limites de gastos</label><label class="switch-row"><input type="checkbox" id="alert-due" data-alert-pref="due" ${data2.alertPreferences?.due !== false ? "checked" : ""}> Avisar sobre contas pr\xF3ximas ou vencidas</label><label class="switch-row"><input type="checkbox" id="alert-negative" data-alert-pref="negative" ${data2.alertPreferences?.negative !== false ? "checked" : ""}> Avisar quando o saldo previsto ficar negativo</label><label class="switch-row"><input type="checkbox" id="alert-sound" data-alert-pref="sound" ${data2.alertPreferences?.sound ? "checked" : ""}> Ativar som nos avisos</label><div class="actions"><button type="button" id="test-alert-sound">Testar som</button><button type="button" id="enable-system-notifications">Ativar notifica\xE7\xF5es do navegador</button></div></section>`;
  }
  function form2() {
    const data2 = ctx.data(),
      editId2 = ctx.editId(),
      selected2 = ctx.selected();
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
