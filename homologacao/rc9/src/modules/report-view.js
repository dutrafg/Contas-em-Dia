// Renderiza filtros e resultados da última revisão consultada.
function reportView(state, categories) {
  const { options, report, page, balancePage, includeEntries } = state;
  const selects = (name, label, values) =>
    `<label>${label}<select name="${name}">${values
      .map(
        ([value, title]) =>
          `<option value="${esc(value)}"${value === options[name] ? " selected" : ""}>${esc(title)}</option>`,
      )
      .join("")}</select></label>`;
  const dates = ["first", "last", "cutoff"]
    .map(
      (name, index) =>
        `<label>${["Início", "Fim", "Corte da previsão"][index]}<input type="date" name="${name}" min="0100-01-01" max="9999-12-31" value="${esc(options[name])}" required></label>`,
    )
    .join("");
  const form = `<form class="panel" id="report-filter"><div class="report-filters">
    ${selects("mode", "Período", [
      ["monthly", "Mês atual"],
      ["annual", "Ano atual"],
      ["custom", "Personalizado"],
    ])}
    ${dates}
    ${selects("category", "Categoria", [["", "Todas"], ...categories.map((x) => [x, x])])}
    ${selects("type", "Tipo", [
      ["", "Todos"],
      ["entrada", "Entrada"],
      ["saida", "Despesa"],
      ["investimento", "Aporte"],
      ["resgate", "Resgate"],
    ])}
    ${selects("status", "Situação", [
      ["", "Todas"],
      ["realizado", "Realizado"],
      ["previsto", "Previsto"],
    ])}
    </div><button class="primary" id="report-generate">Atualizar relatório</button></form>`;
  const heading = `<div class="heading"><div><h1>Relatórios</h1><p>Caixa realizado, previsões e lançamentos por período.</p></div></div>`;
  if (!report)
    return (
      heading +
      form +
      `<p class="panel" role="status">Escolha o período para consultar o relatório.</p>`
    );
  const { totals, planned, balances, filtered } = report;
  const cards = [
    ["Abertura", "opening"],
    ["Entradas", "entrada"],
    ["Despesas", "saida"],
    ["Aportes", "investimento"],
    ...(totals.resgate ? [["Resgates", "resgate"]] : []),
    ["Fechamento", "closing"],
  ]
    .map(
      ([name, key]) =>
        `<div class="card"><span>${name}</span><strong data-report-total="${key}">${formatCents(totals[key])}</strong></div>`,
    )
    .join("");
  const table = (label, headers, rows) =>
    `<div class="report-table" role="region" aria-label="${label}" tabindex="0"><table><thead><tr>${headers.map((x) => `<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const categoriesTable = table(
    "Despesas realizadas por categoria",
    ["Categoria", "Valor"],
    [...totals.categories]
      .sort((a, b) => b[1] - a[1])
      .map(([name, cents]) => [name, formatCents(cents)]),
  );
  const entryWindow = pageWindow(report.rows, page, "report");
  const dailyWindow = pageWindow(balances, balancePage, "report-day");
  const entryTable = table(
    "Lançamentos filtrados",
    ["Data", "Descrição", "Categoria", "Tipo", "Situação", "Fluxo"],
    entryWindow.records.map((r) => [
      fmt(r.date),
      r.title,
      r.category,
      {
        saida: "Despesa",
        investimento: "Aporte",
        entrada: "Entrada",
        resgate: "Resgate",
      }[r.type],
      r.status,
      formatCents(r.delta),
    ]),
  );
  const dailyTable = table(
    "Saldo por dia de movimento",
    ["Data", "Saldo ao fim do dia"],
    dailyWindow.records.map((r) => [fmt(r.date), formatCents(r.balance)]),
  );
  const projection = `<section class="panel"><h2>Previsão global</h2><p>Saldo acumulado até ${fmt(report.cutoff)} <strong data-report-total="projected">${formatCents(totals.projected)}</strong></p><p class="hint">Inclui realizados e previstos até o corte.</p>
    <dl class="report-amounts"><div><dt>Entradas previstas</dt><dd>${formatCents(planned.entrada)}</dd></div><div><dt>Despesas previstas</dt><dd>${formatCents(planned.saida)}</dd></div><div><dt>Aportes previstos</dt><dd>${formatCents(planned.investimento)}</dd></div></dl></section>`;
  return (
    heading +
    form +
    `<div class="report-results">
    <p role="status" id="report-snapshot">Consulta de ${fmt(report.first)} a ${fmt(report.last)} · Revisão ${esc(report.revision)}</p>
    <section aria-label="Caixa global realizado"><h2>Caixa global realizado</h2><div class="report-summary">${cards}</div></section>
    ${projection}
    <div class="report-columns"><section class="panel"><h2>Despesas por categoria</h2>${totals.categories.size ? categoriesTable : "<p>Nenhuma despesa realizada no período.</p>"}</section>
    <section class="panel"><h2>Evolução do saldo realizado</h2><p class="hint">Saldo ao fim dos dias com movimento. Nos demais dias, o saldo permanece igual.</p>${balances.length ? dailyTable + dailyWindow.pager : "<p>Nenhum movimento realizado.</p>"}</section></div>
    <section class="panel"><h2>Lançamentos filtrados</h2>
    <dl class="report-amounts"><div><dt>Fluxo realizado</dt><dd>${formatCents(filtered.realizado)}</dd></div><div><dt>Fluxo previsto</dt><dd>${formatCents(filtered.previsto)}</dd></div></dl>
    <p>${report.rows.length} ${report.rows.length === 1 ? "registro" : "registros"} no recorte · Categoria ${esc(report.category || "todas")} · Tipo ${esc(report.type || "todos")} · Situação ${esc(report.status || "todas")}</p>
    ${report.rows.length ? entryTable + entryWindow.pager : "<p>Nenhum lançamento neste recorte.</p>"}
    <div class="report-export"><label><input id="report-pdf-entries" type="checkbox"${includeEntries ? " checked" : ""}> Incluir lançamentos no PDF</label>
    <button id="report-pdf" class="primary">Baixar PDF</button><button id="report-csv" class="secondary">Baixar CSV</button></div></section>
  </div>`
  );
}

// Mantém a consulta original para ambos os downloads, mesmo se outra aba gravar depois.
function bindReport(state, { readSnapshot, today, render, toast }) {
  const form = document.querySelector("#report-filter");
  if (!form) return;
  form.elements.mode.onchange = () => {
    const mode = form.elements.mode.value;
    if (mode === "custom") return;
    [form.elements.first.value, form.elements.last.value] = reportPreset(
      mode,
      today(),
    );
  };
  for (const name of ["first", "last"])
    form.elements[name].oninput = () => {
      form.elements.mode.value = "custom";
    };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    const options = Object.fromEntries(new FormData(form));
    try {
      const snapshot = await readSnapshot();
      const report = buildFinancialReport(snapshot, options);
      Object.assign(state, { options, report, page: 0, balancePage: 0 });
      log("relatorios", "consulta_concluida");
      if (form.isConnected) render();
    } catch (error) {
      log("relatorios", "consulta_falhou", "warn", { errorName: error.name });
      if (form.isConnected) toast(error.message);
    } finally {
      button.disabled = false;
    }
  };
  for (const [kind, key] of [
    ["report", "page"],
    ["report-day", "balancePage"],
  ]) {
    for (const button of document.querySelectorAll(`[data-${kind}-page]`)) {
      button.onclick = () => {
        state[key] = Number(button.getAttribute(`data-${kind}-page`));
        render();
      };
    }
  }
  const entries = document.querySelector("#report-pdf-entries");
  if (entries)
    entries.onchange = () => {
      state.includeEntries = entries.checked;
    };
  for (const kind of ["pdf", "csv"]) {
    const button = document.querySelector("#report-" + kind);
    if (!button) continue;
    button.onclick = () => {
      try {
        const report = state.report;
        const blob =
          kind === "pdf"
            ? reportPdf(report, {
                includeEntries: state.includeEntries,
                generated: today(),
              })
            : new Blob([reportCsv(report)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `contas-em-dia-${report.first}_${report.last}.${kind}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        log("relatorios", "exportacao_" + kind);
      } catch (error) {
        log("relatorios", "exportacao_falhou", "warn", {
          errorName: error.name,
        });
        toast("Não foi possível exportar. Tente novamente.");
      }
    };
  }
}
