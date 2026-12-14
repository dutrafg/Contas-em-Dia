import { budgetSimulatorView } from "./budget-simulator.js";
import { exportLogs } from "../core/logger.js";
import { localISODate } from "../core/dates.js";
import {
  value,
  realized,
  availableToday,
  projectedBalance,
  sum,
  used,
  usedCents,
} from "./finance.js";
// Formata valores em reais para a interface.
const money = (n) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n || 0,
  );
// Escapa texto digitado antes de colocá-lo no HTML.
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
// Retorna a data local para selecionar o dia atual.
const today = () => localISODate();
// Seleciona o mês corrente nos cartões e limites.
const month = () => today().slice(0, 7);
// Apresenta uma data de lançamento no formato brasileiro.
const fmt = (d) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR");
// Cria as telas usando o estado fornecido pelo controlador, sem alterar os dados.
export function createViews(ctx) {
  // Monta a navegação principal e destaca a página ativa.
  function nav() {
    const tab = ctx.tab();
    return `<nav aria-label="Navegação principal">${[
      ["resumo", "Resumo"],
      ["lancamentos", "Lançamentos"],
      ["agenda", "Agenda"],
      ["limites", "Limites"],
      ["ajustes", "Ajustes"],
    ]
      .map(
        ([id, label]) =>
          `<button data-tab="${id}" class="${tab === id ? "active" : ""}" ${tab === id ? 'aria-current="page"' : ""}>${label}</button>`,
      )
      .join("")}</nav>`;
  }
  // Monta saldo, totais do mês, compromissos e limites.
  function summary() {
    const data = ctx.data();
    let m = month(),
      planned = data.items
        .filter((i) => i.status === "previsto" && i.date >= today())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 5);
    const projectionDate = ctx.forecastDate?.() || today();
    const alerts = ctx.alerts?.() || [];
    const balanceCards = `<section class="balance-grid"><article class="card highlight"><span>Saldo disponível hoje</span><strong>${money(availableToday(data, today()))}</strong><small>Somente entradas, saídas e aportes realizados</small></article><article class="card forecast-card"><label for="projection-date">Saldo previsto até esta data</label><input id="projection-date" type="date" value="${projectionDate}" min="${today()}"><strong>${money(projectedBalance(data, projectionDate))}</strong><small>Inclui lançamentos previstos. Eles ainda não foram realizados.</small></article></section><section class="month-cards" aria-label="Resumo do mês"><article class="card"><span>Entradas do mês</span><strong class="green">${money(sum(data, "entrada", m, realized(data)))}</strong><small>Recebimentos confirmados</small></article><article class="card"><span>Saídas do mês</span><strong class="red">${money(sum(data, "saida", m, realized(data)))}</strong><small>Despesas pagas</small></article><article class="card"><span>Aportes no mês</span><strong class="blue">${money(sum(data, "investimento", m, realized(data)))}</strong><small>Valores separados para investir</small></article></section>`;
    return `<div class="heading"><div><p class="eyebrow">VISÃO GERAL</p><h1>Olá, vamos cuidar das contas.</h1><p>Veja o saldo de hoje e como ele pode ficar com os compromissos previstos.</p></div><button class="primary" id="new">+ Novo lançamento</button></div>${alerts.length ? `<section class="panel alert-panel" aria-live="polite"><h2>Para ficar em dia</h2>${alerts.map((alert) => `<p>${esc(alert.message)}</p>`).join("")}</section>` : ""}${balanceCards}${budgetSimulatorView()}<div class="columns"><section class="panel"><div class="panel-head"><h2>Próximos compromissos</h2><button data-tab="agenda">Ver agenda →</button></div>${planned.length ? list(planned) : empty("Nenhum lançamento previsto. Adicione receitas ou contas futuras.")}</section><section class="panel"><div class="panel-head"><h2>Limites do mês</h2><button data-tab="limites">Ajustar →</button></div>${limitRows()}</section></div>`;
  }
  // Monta uma lista de lançamentos com ações de edição.
  function list(items) {
    return `<div class="item-list">${items.map((i) => `<div class="item"><div class="symbol ${i.type}">${i.type === "entrada" ? "↗" : i.type === "saida" ? "↘" : "◆"}</div><div class="item-info"><strong>${esc(i.title)}${i.installment ? ` · Parcela ${i.installment.index} de ${i.installment.total}` : ""}</strong><small>${fmt(i.date)} · ${esc(i.category || i.type)} · ${i.status === "previsto" ? "Previsto" : "Realizado"}</small>${i.installment && i.status === "previsto" ? `<button data-cancel-installments="${esc(i.installment.groupId)}" class="link-button">Cancelar parcelas futuras</button>` : ""}</div><strong class="amount ${i.type}">${i.type === "entrada" ? "+" : "−"} ${money(value(i))}</strong><button class="icon-button" data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.title)}">✎</button></div>`).join("")}</div>`;
  }
  // Mostra uma mensagem quando uma lista não contém registros.
  function empty(s) {
    return `<p class="empty">${s}</p>`;
  }
  // Monta o histórico e os filtros de lançamentos.
  function entries() {
    const data = ctx.data();
    const filter = ctx.entryFilter?.() || "todos";
    let sorted = [...data.items]
      .filter(
        (item) =>
          filter === "todos" ||
          item.type === filter ||
          (filter === "previsto" && item.status === "previsto"),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    const series = (data.recurring || [])
      .map(
        (s) =>
          `<div class="item"><div class="item-info"><strong>${esc(s.title)}</strong><small>Todo mês · ${s.paused ? "Pausada" : s.endedAt ? "Encerrada" : "Ativa"}</small></div><div class="actions"><button data-recurring="${esc(s.id)}" data-action="${s.paused ? "resume" : "pause"}" ${s.endedAt ? "disabled" : ""}>${s.paused ? "Retomar" : "Pausar"}</button><button data-recurring="${esc(s.id)}" data-action="end" ${s.endedAt ? "disabled" : ""}>Encerrar</button></div></div>`,
      )
      .join("");
    return `<div class="heading"><div><p class="eyebrow">REGISTROS</p><h1>Lançamentos</h1><p>Entradas, despesas e aportes em um só lugar.</p></div><button class="primary" id="new">+ Novo lançamento</button></div><section class="panel"><div class="panel-head"><h2>Histórico</h2><select id="filter" aria-label="Filtrar lançamentos"><option value="todos" ${filter === "todos" ? "selected" : ""}>Todos</option><option value="entrada" ${filter === "entrada" ? "selected" : ""}>Entradas</option><option value="saida" ${filter === "saida" ? "selected" : ""}>Saídas</option><option value="investimento" ${filter === "investimento" ? "selected" : ""}>Aportes</option><option value="previsto" ${filter === "previsto" ? "selected" : ""}>Previstos</option></select></div><div id="records">${sorted.length ? list(sorted) : empty(filter === "todos" ? "Ainda não há lançamentos." : "Nenhum lançamento encontrado.")}</div></section><section class="panel"><h2>Contas que se repetem</h2><p class="hint">As recorrências criam previsões mensais. Você pode pausar, retomar ou encerrar sem apagar o que já foi realizado.</p>${series || empty("Nenhuma recorrência cadastrada.")}</section>`;
  }
  // Monta o calendário com cores conforme os tipos de movimento de cada dia.
  function calendar() {
    const data = ctx.data(),
      viewMonth = ctx.viewMonth(),
      selected = ctx.selected();
    let [y, m] = viewMonth.split("-").map(Number),
      first = new Date(y, m - 1, 1).getDay(),
      days = new Date(y, m, 0).getDate();
    let names = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    let cells = Array.from({ length: first }, () => "<span></span>").join("");
    for (let day = 1; day <= days; day++) {
      let date = `${viewMonth}-${String(day).padStart(2, "0")}`,
        items = data.items.filter((i) => i.date === date),
        income = items.some((i) => i.type === "entrada"),
        expense = items.some(
          (i) => i.type === "saida" || i.type === "investimento",
        ),
        tone =
          income && expense
            ? "mixed"
            : income
              ? "income"
              : expense
                ? "expense"
                : "";
      const movement =
        tone === "mixed"
          ? "entrada e saída"
          : tone === "income"
            ? "entrada"
            : tone === "expense"
              ? "saída ou aporte"
              : "sem movimento";
      cells += `<button class="day ${tone} ${date === selected ? "selected" : ""} ${date === today() ? "today" : ""}" data-date="${date}" aria-pressed="${date === selected}" aria-label="${fmt(date)}: ${items.length} ${items.length === 1 ? "lançamento" : "lançamentos"}; ${movement}"><b>${day}</b><small>${items.length ? items.length + " item" + (items.length > 1 ? "s" : "") : ""}</small></button>`;
    }
    let items = data.items.filter((i) => i.date === selected);
    return `<div class="heading"><div><p class="eyebrow">PLANEJE SEUS DIAS</p><h1>Agenda financeira</h1><p>Verde: entrada · vermelho: saída ou aporte · meio a meio: ambos.</p></div><button class="primary" id="new">+ Agendar para ${fmt(selected)}</button></div><div class="columns calendar-layout"><section class="panel"><div class="panel-head"><button id="prev" aria-label="Mês anterior">‹</button><h2>${new Date(y, m - 1, 2).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2><button id="next" aria-label="Próximo mês">›</button></div><div class="calendar-grid">${names.map((n) => `<span class="weekday">${n}</span>`).join("")}${cells}</div></section><section class="panel"><div class="panel-head"><h2>${fmt(selected)}</h2><button id="add-day">+ Adicionar</button></div>${items.length ? list(items) : empty("Nada agendado neste dia.")}</section></div>`;
  }
  // Acompanha todos os limites salvos, inclusive quando o valor é zero.
  function limitRows() {
    const data = ctx.data();
    const categories = data.categories.filter((name) =>
      Object.hasOwn(data.limits, name),
    );
    return categories
      .map((name) => {
        const max = Number(data.limits[name]) || 0;
        const spent = used(data, name, month());
        const percent = max
          ? Math.floor(
              (usedCents(data, name, month()) * 100) / Math.round(max * 100),
            )
          : 0;
        return `<div class="limit-row"><div class="spread"><strong>${esc(name)}</strong><span>${money(spent)} / ${max ? money(max) : "sem limite"}</span></div><div class="track"><div class="fill ${percent >= 100 ? "danger" : percent >= 75 ? "warning" : ""}" style="width:${Math.min(percent, 100)}%"></div></div><small>${max ? percent + "% utilizado" : "Defina um limite para acompanhar"}</small></div>`;
      })
      .join("");
  }

  // Desenha um teto já salvo com a opção de removê-lo do orçamento.
  function savedLimitRow(name, amount) {
    return `<label class="limit-editor-row">${esc(name)}<span class="inline-limit"><input data-limit="${esc(name)}" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" value="${amount}" required><button type="button" data-remove-limit="${esc(name)}" aria-label="Tirar ${esc(name)} dos limites">Tirar dos limites</button></span></label>`;
  }

  // Exibe as categorias fora do orçamento em um seletor sem duplicar linhas.
  function limitCategoryPicker(available) {
    const options = available
      .map((name) => `<option value="${esc(name)}">${esc(name)}</option>`)
      .join("");
    const emptyMessage = available.length
      ? "Escolha uma categoria"
      : "Todas as categorias já estão no orçamento";
    return `<label>Adicionar categoria ao orçamento<select id="add-limit-category"><option value="">${emptyMessage}</option>${options}</select></label><button type="button" id="add-limit-row" class="secondary" ${available.length ? "" : "disabled"}>+ Incluir categoria</button>`;
  }

  // Permite editar tetos e categorias sem fixar o orçamento em apenas duas opções.
  function limits() {
    const data = ctx.data();
    const configured = data.categories.filter((name) =>
      Object.hasOwn(data.limits, name),
    );
    const available = data.categories.filter(
      (name) => !Object.hasOwn(data.limits, name),
    );
    const rows = configured
      .map((name) => savedLimitRow(name, Number(data.limits[name]) || 0))
      .join("");
    const categoryRows = data.categories
      .map(
        (name) =>
          `<div class="category-row"><strong>${esc(name)}</strong><div class="actions">${name !== "Outros" ? `<button type="button" data-rename="${esc(name)}">Renomear</button><button type="button" data-remove="${esc(name)}">Excluir</button>` : "<small>Categoria padrão</small>"}</div></div>`,
      )
      .join("");
    return `<div class="heading"><div><p class="eyebrow">ORÇAMENTO</p><h1>Limites de gastos</h1><p>Defina quanto pode gastar por mês em cada categoria.</p></div></div><div class="columns"><section class="panel"><div class="panel-head"><h2>Todos os limites mensais</h2></div><form id="limit-form">${rows}<div id="new-limit-rows"></div>${limitCategoryPicker(available)}<button class="primary save-all-limits">Salvar todos os limites</button></form></section><section class="panel"><h2>Acompanhamento deste mês</h2>${limitRows()}<p class="hint">Contamos apenas despesas marcadas como realizadas. Valores previstos não entram até serem confirmados.</p></section></div><section class="panel categories-panel"><div class="panel-head"><h2>Categorias do aplicativo</h2></div><p class="hint">“Tirar dos limites” mantém a categoria disponível nos lançamentos. Para apagar a categoria do aplicativo, use Excluir abaixo.</p><form id="add-category-form" class="inline-form"><label>Nova categoria<input name="name" maxlength="45" placeholder="Ex.: Academia" required></label><button class="primary">+ Criar categoria</button></form><div class="category-list">${categoryRows}</div><p class="hint">Categorias com lançamentos podem ser renomeadas. A exclusão só é permitida quando não há histórico.</p></section>`;
  }
  // Exibe a auditoria por módulo e separa falhas de recursos opcionais.
  function diagnosticPage() {
    const data = ctx.data();
    const backupState = ctx.backupState?.() || {};
    const checks =
      ctx.checks() ||
      exportLogs(data, ctx.diskStatus(), null, backupState, ctx.loadIssue?.())
        .checks;
    const report = exportLogs(
      data,
      ctx.diskStatus(),
      checks,
      backupState,
      ctx.loadIssue?.(),
    );
    const failures = checks.filter((c) => c.status === "fail").length;
    const warnings = checks.filter((c) => c.status === "info").length;
    const byModule = Object.groupBy
      ? Object.groupBy(checks, (c) => c.module)
      : checks.reduce(
          (groups, c) => ((groups[c.module] ||= []).push(c), groups),
          {},
        );
    return `<div class="heading"><div><p class="eyebrow">AJUDA</p><h1>Verificar aplicativo</h1><p>Use esta opção se algo não estiver funcionando direito.</p></div>${ctx.settingsSection?.() === "diagnostico" ? '<button id="settings-back" class="secondary">← Voltar para Ajustes</button>' : ""}</div><section class="panel diagnostic-simple"><h2>${failures ? "Encontramos algo para conferir" : "O aplicativo está funcionando"}</h2><p>${failures ? `${failures} problema(s) encontrado(s). Abra os detalhes ou baixe o relatório para pedir ajuda.` : warnings ? "Não encontramos erros. Alguns recursos dependem do navegador ou de abrir o app pela internet." : "Não encontramos problemas."}</p><div class="actions diagnostic-actions"><button id="verify" class="secondary">Verificar novamente</button><button class="primary download-report" id="logs-report" data-download-logs><span class="download-icon" aria-hidden="true">↓</span><span class="download-label" data-idle-label="Baixar relatório para suporte">Baixar relatório para suporte</span></button></div></section><details class="diagnostic-details"><summary>Ver detalhes técnicos</summary><p class="hint">Estas informações ajudam no suporte. Você não precisa entendê-las para usar o aplicativo.</p><div class="diagnostic-summary"><span>Verificações concluídas: <strong>${checks.filter((c) => c.status === "ok").length} de ${checks.length}</strong></span><span>Problemas: <strong>${failures}</strong></span><span>Avisos: <strong>${warnings}</strong></span><span>Registros técnicos: <strong>${report.events.length}</strong></span></div><div class="diagnostic-groups">${Object.entries(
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
            `<div class="diagnostic-row"><span><strong>${esc(e.module)}</strong> · ${esc(e.action)}<small>${new Date(e.time).toLocaleString("pt-BR")}</small></span><b class="${e.level === "error" ? "red" : "green"}">${esc(e.level)}</b></div>`,
        )
        .join("") || empty("Nenhum evento ainda.")
    }</section><p class="hint">Os testes usam dados temporários. O relatório não inclui descrições, valores ou observações das suas contas.</p></details>`;
  }
  // Mostra vínculo de arquivo e operações de backup manual.
  function settings(section = ctx.settingsSection?.()) {
    const data = ctx.data(),
      diskStatus = ctx.diskStatus(),
      backupState = ctx.backupState?.() || {};
    if (section === "diagnostico") return diagnosticPage();
    return `<div class="heading"><div><p class="eyebrow">SEUS DADOS</p><h1>Ajustes</h1><p>Backup, armazenamento e ajuda do aplicativo.</p></div></div><div class="columns"><section class="panel"><h2>Arquivo no dispositivo</h2><p>Vincule um arquivo JSON no Chrome ou Edge de computador para gravar uma cópia a cada alteração. Talvez seja necessário autorizar novamente após fechar o navegador.</p><p><strong>Estado:</strong> ${esc(diskStatus)}</p><p class="hint" id="last-file-backup">Última cópia em arquivo confirmada: ${backupState.lastSuccessfulWriteAt ? new Date(backupState.lastSuccessfulWriteAt).toLocaleString("pt-BR") : "ainda não confirmada"}.</p><p class="hint">${backupState.permissionExpired ? "A permissão expirou. Vincule o arquivo novamente." : backupState.lastError ? "A última gravação falhou. Tente vincular novamente." : backupState.linked ? "Arquivo vinculado neste navegador." : "Nenhum arquivo vinculado."}</p><button id="link-file" class="primary">${backupState.permissionExpired ? "Autorizar arquivo novamente" : "Vincular arquivo para backup automático"}</button><p class="hint">Em celulares ou navegadores sem acesso a arquivos, use o backup manual. O aplicativo continua salvando automaticamente no navegador.</p></section><section class="panel"><h2>Backup manual</h2><p>Guarde uma cópia fora do navegador e restaure quando precisar.</p><div class="actions"><button id="export">Baixar JSON</button><button id="import">Importar JSON</button><input id="import-file" type="file" accept=".json,application/json" hidden></div><p class="hint">Última alteração: ${data.updatedAt ? new Date(data.updatedAt).toLocaleString("pt-BR") : "nenhuma"}.</p><p class="hint">Os backups JSON são arquivos comuns, sem senha. Guarde-os em um local protegido.</p></section></div><section class="panel"><h2>Aparência</h2><label for="theme-picker">Cores do aplicativo<select id="theme-picker"><option value="auto" ${(data.uiPreferences?.theme || "auto") === "auto" ? "selected" : ""}>Seguir o aparelho</option><option value="light" ${data.uiPreferences?.theme === "light" ? "selected" : ""}>Claro</option><option value="dark" ${data.uiPreferences?.theme === "dark" ? "selected" : ""}>Escuro</option></select></label></section><section class="panel"><h2>Ajuda e verificação</h2><p>Se algo parecer errado, faça uma verificação. O relatório técnico não mostra descrições nem valores das suas contas.</p><button class="primary" id="open-diagnostics">Verificar aplicativo</button></section><section class="panel"><h2>Avisos do aplicativo</h2><p class="hint">Os avisos aparecem dentro do aplicativo. O som fica desligado até você ativá-lo. Avisos podem não chegar com o aplicativo fechado.</p><label class="switch-row"><input type="checkbox" id="alert-limits" data-alert-pref="limits" ${data.alertPreferences?.limits !== false ? "checked" : ""}> Avisar sobre limites de gastos</label><label class="switch-row"><input type="checkbox" id="alert-due" data-alert-pref="due" ${data.alertPreferences?.due !== false ? "checked" : ""}> Avisar sobre contas próximas ou vencidas</label><label class="switch-row"><input type="checkbox" id="alert-negative" data-alert-pref="negative" ${data.alertPreferences?.negative !== false ? "checked" : ""}> Avisar quando o saldo previsto ficar negativo</label><label class="switch-row"><input type="checkbox" id="alert-sound" data-alert-pref="sound" ${data.alertPreferences?.sound ? "checked" : ""}> Ativar som nos avisos</label><div class="actions"><button type="button" id="test-alert-sound">Testar som</button><button type="button" id="enable-system-notifications">Ativar notificações do navegador</button></div></section>`;
  }
  // Monta o formulário para criar ou editar um lançamento.
  function form() {
    const data = ctx.data(),
      editId = ctx.editId(),
      selected = ctx.selected();
    let i = data.items.find((x) => x.id === editId);
    const canSchedule = !i;
    const defaultStatus =
      i?.status || (selected > today() ? "previsto" : "realizado");
    return `<form id="entry-form"><div class="panel-head"><h2>${i ? "Editar lançamento" : "Novo lançamento"}</h2><button type="button" id="close" aria-label="Fechar">✕</button></div>${i?.installment || i?.recurringId ? `<p class="hint">Esta alteração vale somente para este lançamento. As outras parcelas ou meses não serão alterados.</p>` : ""}<label>Descrição<input name="title" maxlength="100" required value="${esc(i?.title || "")}" placeholder="Ex.: Compra do mercado"></label><div class="form-grid"><label>Tipo<select name="type"><option value="entrada" ${i?.type === "entrada" ? "selected" : ""}>Entrada</option><option value="saida" ${i?.type === "saida" || !i ? "selected" : ""}>Saída</option><option value="investimento" ${i?.type === "investimento" ? "selected" : ""}>Aporte</option></select></label><label>Valor (R$)<input name="amount" type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" required value="${i ? (i.cents / 100).toFixed(2) : ""}"></label><label>Data<input name="date" type="date" required value="${i?.date || selected || today()}"></label><label>Situação<select name="status"><option value="realizado" ${defaultStatus === "realizado" ? "selected" : ""}>Realizado</option><option value="previsto" ${defaultStatus === "previsto" ? "selected" : ""}>Previsto</option></select></label></div><div class="category-picker"><label>Categoria<select name="category">${data.categories.map((name) => `<option value="${esc(name)}" ${i?.category === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label><button type="button" id="edit-categories" class="secondary" aria-expanded="false">Editar categorias</button></div><fieldset class="schedule-options" ${!canSchedule ? "hidden" : ""}><legend>Repetição e parcelas (opcional)</legend><label><input type="checkbox" name="recurring" id="recurring-monthly" ${i?.recurringId ? "disabled" : ""}> Repetir todo mês</label><small>Cria previsões mensais; não altera o saldo até confirmar.</small><label>Compra parcelada<input type="number" name="installments" min="1" max="60" value="1" ${i?.installment ? "disabled" : ""}></label><small>Se parcelar, informe o valor de cada parcela; a data acima será da primeira.</small></fieldset><div id="category-tools" class="category-tools" hidden><label>Nome da categoria<input id="category-name" maxlength="45" placeholder="Ex.: Academia"></label><div class="actions"><button type="button" id="category-add">+ Criar</button><button type="button" id="category-rename">Renomear selecionada</button><button type="button" id="category-remove">Excluir selecionada</button></div><small>Ao renomear, o histórico e os limites acompanham a categoria.</small></div><label>Observações<textarea name="notes" maxlength="500" rows="2">${esc(i?.notes || "")}</textarea></label><div class="actions">${i ? '<button type="button" class="delete" id="delete">Excluir</button>' : ""}<button class="primary">Salvar lançamento</button></div></form>`;
  }
  return {
    nav,
    summary,
    list,
    empty,
    entries,
    calendar,
    limitRows,
    limits,
    diagnosticPage,
    settings,
    form,
  };
}
