// Renderiza filtros e resultados da última revisão consultada.
function reportView(state, categories, currentRevision, isOpen) {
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
  const filterCount = [options.category, options.type, options.status].filter(Boolean).length;
  const range = `${fmt(options.first)} a ${fmt(options.last)}`;
  const form = `<form class="panel" id="report-filter">
    <div class="report-filter-bar">
    ${selects("mode", "Período", [
      ["monthly", "Mês atual"],
      ["annual", "Ano atual"],
      ["custom", "Personalizado"],
    ])}
    <button class="primary" id="report-generate">${report ? "Atualizar" : "Consultar"}</button>
    </div>
    <details id="report-advanced" data-keep-open ${isOpen?.("report-advanced") ? "open" : ""}>
      <summary id="report-advanced-toggle">${uiIcon("filter")} <span>Filtros e datas</span>${filterCount ? `<span class="report-filter-count">${filterCount} ${filterCount === 1 ? "ativo" : "ativos"}</span>` : ""}</summary>
      <div class="report-filters">${dates}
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
    </div></details>
    <p class="report-filter-range">${range}</p></form>`;
  const heading = `<div class="heading"><div><h1>Relatórios</h1><p>Caixa realizado, previsões e lançamentos por período.</p></div></div>`;
  if (!report)
    return (
      heading +
      form +
      `<section class="panel">${emptyState("Relatório pronto para consultar", "Escolha o período e toque em Consultar.", "relatorios")}</section>`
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
        `<div class="card${key === "closing" ? " report-closing" : ""}"><span>${name}</span><strong class="${key === "closing" && totals[key] < 0 ? "red" : ""}" data-report-total="${key}">${formatCents(totals[key])}</strong></div>`,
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
    <dl class="report-amounts"><div><dt>Entradas previstas</dt><dd>${formatCents(planned.entrada)}</dd></div><div><dt>Despesas previstas</dt><dd>${formatCents(planned.saida)}</dd></div><div><dt>Aportes previstos</dt><dd>${formatCents(planned.investimento)}</dd></div><div><dt>Resgates previstos</dt><dd>${formatCents(planned.resgate)}</dd></div></dl></section>`;
  return (
    heading +
    form +
    `<div class="report-results">
    <p role="status" id="report-snapshot">Consulta de ${fmt(report.first)} a ${fmt(report.last)}</p>${report.revision !== currentRevision ? '<p class="report-stale" role="status">Os dados foram alterados desde esta consulta. Atualize o relatório para obter os valores atuais. Os downloads abaixo correspondem à consulta anterior.</p>' : ""}
    <section aria-label="Caixa global realizado"><h2>Caixa global realizado</h2><div class="report-summary">${cards}</div></section>
    ${projection}
    <div class="report-columns"><section class="panel"><h2>Despesas por categoria</h2>${totals.categories.size ? categoriesTable : emptyState("Nenhuma despesa realizada no período.")}</section>
    <section class="panel"><h2>Evolução do saldo realizado</h2><p class="hint">Saldo ao fim dos dias com movimento. Nos demais dias, o saldo permanece igual.</p>${balances.length ? dailyTable + dailyWindow.pager : emptyState("Nenhum movimento realizado.", "O saldo diário aparece quando um lançamento é marcado como realizado.")}</section></div>
    <section class="panel"><h2>Lançamentos filtrados</h2>
    <dl class="report-amounts"><div><dt>Fluxo realizado</dt><dd>${formatCents(filtered.realizado)}</dd></div><div><dt>Fluxo previsto</dt><dd>${formatCents(filtered.previsto)}</dd></div></dl>
    <p>${report.rows.length} ${report.rows.length === 1 ? "registro" : "registros"} no recorte · Categoria ${esc(report.category || "todas")} · Tipo ${esc(report.type || "todos")} · Situação ${esc(report.status || "todas")}</p>
    ${report.rows.length ? `<p class="report-scroll-hint hint">Deslize a tabela para ver todas as colunas.</p>` + entryTable + entryWindow.pager : emptyState("Nenhum lançamento neste recorte.", "Ajuste o período ou os filtros e consulte novamente.", "search")}
    <div class="report-export"><label><input id="report-pdf-entries" type="checkbox"${includeEntries ? " checked" : ""}> Incluir lançamentos no PDF</label>
    <button id="report-pdf" class="primary">${uiIcon("download")} PDF</button><button id="report-csv" class="secondary">${uiIcon("download")} CSV</button></div></section>
  </div>`
  );
}

// Mantém a consulta original para ambos os downloads, mesmo se outra aba gravar depois.
function bindReport(state, { readSnapshot, today, render, toast }) {
  const form = document.querySelector("#report-filter");
  if (!form) return;
  const advanced = form.querySelector("#report-advanced");
  const range = form.querySelector(".report-filter-range");
  const refreshRange = () => {
    const { first, last } = form.elements;
    range.textContent = first.value && last.value ? `${fmt(first.value)} a ${fmt(last.value)}` : "Preencha as datas do período.";
  };
  form.addEventListener("invalid", event => {
    if (advanced.contains(event.target)) advanced.open = true;
  }, true);
  form.elements.mode.onchange = () => {
    const mode = form.elements.mode.value;
    if (mode === "custom") {
      advanced.open = true;
      form.elements.first.focus();
      return;
    }
    [form.elements.first.value, form.elements.last.value] = reportPreset(
      mode,
      today(),
    );
    refreshRange();
  };
  for (const name of ["first", "last"])
    form.elements[name].oninput = () => {
      form.elements.mode.value = "custom";
      refreshRange();
    };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector("#report-generate");
    button.disabled = true;
    const options = Object.fromEntries(new FormData(form));
    try {
      const snapshot = await readSnapshot();
      const report = buildFinancialReport(snapshot, options);
      if (!form.isConnected) return;
      Object.assign(state, { options, report, page: 0, balancePage: 0 });
      advanced.open = false;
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
        document.querySelector(`#${kind}-page-status`)?.focus();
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
        downloadLocalFile(blob, `contas-em-dia-${report.first}_${report.last}.${kind}`);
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

