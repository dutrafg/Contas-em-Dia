// Neutraliza células de texto interpretáveis como fórmula e escapa o formato CSV.
function reportCsvCell(value) {
  const text = String(value ?? "");
  const dangerous =
    /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text);
  return '"' + (dangerous ? "'" : "") + text.replaceAll('"', '""') + '"';
}

// Valores numéricos usam vírgula decimal, sem separador de milhar e sem formatação flutuante.
function reportDecimal(cents) {
  const absolute = Math.abs(cents);
  return (
    (cents < 0 ? "-" : "") +
    Math.floor(absolute / 100) +
    "," +
    String(absolute % 100).padStart(2, "0")
  );
}

// CSV de lançamentos, com sinal de caixa, metadados do snapshot e UTF-8 BOM.
function reportCsv(report) {
  const header =
    "id;data;descrição;tipo;situação;categoria;fluxo_brl;revisão;início;fim;corte";
  const rows = report.rows.map((row) =>
    [
      ...[row.id, row.date, row.title, row.type, row.status, row.category].map(
        reportCsvCell,
      ),
      reportDecimal(row.delta),
      report.revision,
      report.first,
      report.last,
      report.cutoff,
    ].join(";"),
  );
  return "\ufeff" + [header, ...rows].join("\r\n") + "\r\n";
}

// Gera A4 localmente. Quebra as descrições antes de decidir se a linha cabe na página.
function reportPdf(
  report,
  { includeEntries = true, generated = localISODate() } = {},
) {
  const { jsPDF } = globalThis.jspdf;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  for (const [file, style] of [
    ["Regular", "normal"],
    ["Bold", "bold"],
  ]) {
    const name = "CedReport-" + file + ".ttf";
    doc.addFileToVFS(name, globalThis.cedPdfFonts[file]);
    doc.addFont(name, "CedReport", style);
  }
  doc.setProperties({
    title: "Contas em Dia - Relatório financeiro",
    creator: "Contas em Dia " + APP_VERSION,
  });
  let y;
  let section = "";
  // Preserva a identificação de caracteres sem glifo em vez de omiti-los no PDF.
  doc.setFont("CedReport", "normal");
  const font = doc.getFont().metadata;
  const text = (value) =>
    Array.from(
      String(value)
        .normalize("NFC")
        .replace(/[\p{Cc}\p{Cf}]/gu, " "),
      (char) => {
        const point = char.codePointAt(0);
        return font.characterToGlyph(point)
          ? char
          : "[U+" + point.toString(16).toUpperCase() + "]";
      },
    ).join("");
  const money = (cents) => formatCents(cents).replace(/\u00a0/g, " ");
  function header() {
    doc.setFillColor(12, 54, 45);
    doc.rect(0, 0, 210, 25, "F");
    doc.setTextColor(255);
    doc.setFontSize(16);
    doc.setFont("CedReport", "bold");
    doc.text("Contas em Dia", 14, 11);
    doc.setFont("CedReport", "normal");
    doc.setFontSize(10);
    doc.text("Relatório financeiro · " + APP_VERSION, 14, 19);
    doc.setTextColor(24, 46, 42);
    doc.text(
      report.first + " a " + report.last + "   |   Revisão " + report.revision,
      14,
      33,
    );
    y = 44;
  }
  function sectionLabel(label) {
    doc.setFont("CedReport", "bold");
    doc.setFontSize(11);
    doc.text(label, 14, y);
    doc.setFont("CedReport", "normal");
    doc.setFontSize(9);
    y += 7;
  }
  function ensure(height) {
    if (y + height <= 276) return;
    doc.addPage();
    header();
    if (section) sectionLabel(section);
  }
  function heading(label) {
    section = "";
    ensure(19);
    section = label;
    sectionLabel(label);
  }
  function line(label, amount) {
    ensure(6);
    doc.text(label, 14, y);
    if (amount !== undefined) doc.text(amount, 196, y, { align: "right" });
    y += 6;
  }
  function wrapped(label, width = 182) {
    const lines = doc.splitTextToSize(text(label), width);
    ensure(lines.length * 4 + 3);
    for (const part of lines) {
      doc.text(part, 14, y);
      y += 4;
    }
    y += 2;
  }
  header();
  doc.setFontSize(9);
  wrapped("Gerado em " + generated + " · Corte da previsão " + report.cutoff);
  wrapped(
    "Filtros dos lançamentos: categoria " +
      (report.category || "todas") +
      ", tipo " +
      (report.type || "todos") +
      ", situação " +
      (report.status || "todas"),
  );
  if (
    [report.category, ...report.totals.categories.keys()].some((value) =>
      text(value).includes("[U+"),
    ) ||
    (includeEntries &&
      report.rows.some(
        (row) =>
          text(row.title).includes("[U+") || text(row.category).includes("[U+"),
      ))
  )
    wrapped(
      "Caracteres fora da fonte aparecem como [U+...] neste PDF. O CSV preserva o texto em UTF-8.",
    );
  heading("Caixa global realizado");
  for (const [label, key] of [
    ["Abertura", "opening"],
    ["Entradas", "entrada"],
    ["Despesas", "saida"],
    ["Aportes", "investimento"],
    ...(report.totals.resgate ? [["Resgates", "resgate"]] : []),
    ["Fechamento", "closing"],
  ]) {
    line(label, money(report.totals[key]));
  }
  line("Projeção acumulada até o corte", money(report.totals.projected));
  line("Despesas previstas do período", money(report.planned.saida));
  line(
    "Fluxo realizado dos lançamentos filtrados",
    money(report.filtered.realizado),
  );
  line(
    "Fluxo previsto dos lançamentos filtrados",
    money(report.filtered.previsto),
  );
  line("Quantidade de lançamentos filtrados", String(report.rows.length));
  heading("Despesas realizadas por categoria (global)");
  if (!report.totals.categories.size) line("Nenhuma despesa realizada.");
  for (const [category, cents] of report.totals.categories) {
    const categoryLines = doc.splitTextToSize(text(category), 126);
    ensure(categoryLines.length * 4 + 3);
    doc.text(categoryLines, 14, y);
    doc.text(money(cents), 196, y, { align: "right" });
    y += categoryLines.length * 4 + 3;
  }
  if (includeEntries) {
    heading("Lançamentos filtrados");
    if (!report.rows.length) line("Nenhum lançamento neste recorte.");
    for (const row of report.rows) {
      const description = doc.splitTextToSize(text(row.title), 123);
      const detail = doc.splitTextToSize(
        text(
          row.date +
            " · " +
            row.category +
            " · " +
            row.type +
            " · " +
            row.status,
        ),
        123,
      );
      ensure((description.length + detail.length) * 4 + 4);
      doc.text(description, 14, y);
      doc.text(money(row.delta), 196, y, { align: "right" });
      y += description.length * 4;
      doc.text(detail, 14, y);
      y += detail.length * 4 + 4;
    }
  }
  const pages = doc.getNumberOfPages();
  for (let index = 1; index <= pages; index++) {
    doc.setPage(index);
    doc.setFontSize(9);
    doc.setTextColor(55, 76, 72);
    doc.text("Contas em Dia", 14, 287);
    doc.text("Página " + index + " / " + pages, 196, 287, { align: "right" });
  }
  return doc.output("blob");
}
