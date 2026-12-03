const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { fillBackup } = require("./flows.cjs");
const fixture = require("../fixtures/backup-rc10-report.json");

async function restore(page, data) {
  await page.locator("nav [data-tab=ajustes]").click();
  await page.waitForFunction(
    () => !document.querySelector("#toast")?.classList.contains("show"),
  );
  page.once("dialog", (dialog) => dialog.accept());
  await fillBackup(page, data);
  await page
    .locator("#toast")
    .filter({ hasText: "Backup restaurado" })
    .waitFor()
    .catch(async (error) => {
      throw new Error(
        error.message +
          " · mensagem observada: " +
          (await page.locator("#toast").textContent()),
      );
    });
}

async function download(page, kind, file) {
  const future = page.waitForEvent("download");
  await page.locator("#report-" + kind).click();
  await (await future).saveAs(file);
}

function parseCsv(file) {
  return JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        'import csv,json,sys; print(json.dumps(list(csv.DictReader(open(sys.argv[1], encoding="utf-8-sig", newline=""), delimiter=";"))))',
        file,
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  );
}

function parsePdf(file) {
  assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), "%PDF-");
  return execFileSync("pdftotext", ["-layout", file, "-"], {
    encoding: "utf8",
  });
}

async function exerciseReports({ context, page, url, check, destination }) {
  await check(
    "Relatórios conciliam tela, PDF e CSV offline",
    "Saldo 2.573,91 e projeção 2.573,90 conciliados com os arquivos reais.",
    async () => {
      const unicode = structuredClone(fixture);
      unicode.items.find((row) => row.id === "mercado").title += " 🧪";
      await restore(page, unicode);
      await page.locator("nav [data-tab=resumo]").click();
      assert.match(await page.locator("main").innerText(), /2\.573,91/);
      await page.locator("nav [data-tab=relatorios]").click();
      await page.locator("[name=cutoff]").fill("2026-12-10");
      await page.locator("#report-generate").click();
      const expected = {
        opening: "500,00",
        entrada: "3.000,00",
        saida: "626,09",
        investimento: "300,00",
        closing: "2.573,91",
        projected: "2.573,90",
      };
      for (const [key, value] of Object.entries(expected)) {
        assert.equal(
          (
            await page.locator("[data-report-total=" + key + "]").innerText()
          ).replace(/^R\$\s*/, ""),
          value,
        );
      }
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await context.setOffline(true);
      const csv = path.join(destination, "Relatorio-RC11-sintetico.csv");
      const pdf = path.join(destination, "Relatorio-RC11-sintetico.pdf");
      try {
        await download(page, "csv", csv);
        await download(page, "pdf", pdf);
      } finally {
        await context.setOffline(false);
      }
      const rows = parseCsv(csv);
      assert.deepEqual(
        rows.map((r) => r.id),
        ["receita", "mercado", "conta", "aporte", "previsto"],
      );
      const cents = rows.reduce(
        (acc, r) => acc + BigInt(r.fluxo_brl.replace(",", "")),
        0n,
      );
      assert.equal(cents, 207390n);
      assert.equal(rows[1].fluxo_brl, "-175,29");
      assert.match(rows[1].descrição, /🧪/);
      assert.equal(rows[4]["situação"], "previsto");
      assert(
        rows.every(
          (r) =>
            r.corte === "2026-12-10" &&
            r.início === "2026-12-01" &&
            r.fim === "2026-12-31",
        ),
      );
      const pdfText = parsePdf(pdf);
      for (const [label, value] of [
        ["Abertura", "500,00"],
        ["Entradas", "3.000,00"],
        ["Despesas", "626,09"],
        ["Aportes", "300,00"],
        ["Fechamento", "2.573,91"],
        ["Projeção acumulada", "2.573,90"],
      ]) {
        const line = pdfText.split("\n").find((x) => x.includes(label));
        assert(line?.includes(value), label + " ausente em " + line);
      }
      assert.equal(pdfText.match(/Despesa prevista/g)?.length, 1);
      assert.match(pdfText, /\[U\+1F9EA\]/);
      assert.match(pdfText, /Caracteres fora da fonte/);
      execFileSync("pdftoppm", [
        "-f",
        "1",
        "-l",
        "1",
        "-r",
        "92",
        "-png",
        "-singlefile",
        pdf,
        path.join(destination, "PDF-RC11-curto"),
      ]);
      const widths = [];
      for (const width of [320, 360, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const actual = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        assert(actual <= width, `overflow em ${width}px: ${actual}`);
        widths.push(width);
        if ([390, 1440].includes(width))
          await page.screenshot({
            path: path.join(destination, `Relatorios-RC11-${width}.png`),
            fullPage: true,
          });
      }
      await page.emulateMedia({ colorScheme: "dark" });
      await page.setViewportSize({ width: 390, height: 900 });
      await page.screenshot({
        path: path.join(destination, "Relatorios-RC11-390-Escuro.png"),
        fullPage: true,
      });
      await page.emulateMedia({ colorScheme: "light" });
      return {
        expected,
        csvRows: rows.length,
        csvNetCents: Number(cents),
        widths,
        offline: true,
      };
    },
  );

  await check(
    "Relatório fixa a revisão e separa filtros de caixa global",
    "Escrita concorrente atualiza somente após nova consulta; filtros não alteram fechamento.",
    async () => {
      await page
        .locator("#report-filter [name=category]")
        .selectOption("Mercado");
      await page.locator("#report-generate").click();
      await page
        .locator("main")
        .getByText("1 registro no recorte", { exact: false })
        .waitFor();
      const revision = await page.locator("#report-snapshot").innerText();
      const other = await context.newPage();
      await other.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
      await other.goto(url);
      await other.locator(".brand").waitFor();
      const changed = structuredClone(fixture);
      changed.items.find((x) => x.id === "receita").cents += 1;
      await restore(other, changed);
      const filename = path.join(destination, "Relatorio-RC11-filtrado.csv");
      await download(page, "csv", filename);
      const selected = parseCsv(filename);
      assert.equal(selected.length, 1);
      assert.equal(selected[0].id, "mercado");
      assert(revision.endsWith(selected[0]["revisão"]));
      assert.match(
        await page.locator("[data-report-total=closing]").innerText(),
        /2\.573,91/,
      );
      await page.locator("#report-generate").click();
      await page
        .locator("[data-report-total=closing]")
        .filter({ hasText: /2\.573,92/ })
        .waitFor();
      await page.reload();
      await page.locator("nav [data-tab=relatorios]").click();
      await page.locator("#report-generate").click();
      await page
        .locator("[data-report-total=closing]")
        .filter({ hasText: /2\.573,92/ })
        .waitFor();
      await other.close();
      return {
        frozenRevision: selected[0]["revisão"],
        updatedClosingCents: 257392,
      };
    },
  );

  await check(
    "PDF longo, PDF vazio e CSV de volume",
    "Paginação válida, linhas únicas e CSV de 10 mil sem perda de registros.",
    async () => {
      const big = structuredClone(fixture);
      big.items = Array.from({ length: 10000 }, (_, i) => ({
        ...fixture.items[2],
        id: "relatorio-volume-" + i,
        title:
          "Linha " +
          String(i).padStart(5, "0") +
          " ação e conferência da descrição de tamanho prolongado",
        cents: 1,
        category: i < 180 ? "Mercado" : "Outros",
        categoryId: fixture.categoryIds[i < 180 ? "Mercado" : "Outros"],
      }));
      await restore(page, big);
      await page.locator("nav [data-tab=relatorios]").click();
      await page.locator("#report-filter [name=category]").selectOption("");
      const started = performance.now();
      await page.locator("#report-generate").click();
      await page
        .locator("main")
        .getByText("10000 registros no recorte", { exact: false })
        .waitFor();
      const renderMs = performance.now() - started;
      const file = path.join(destination, "Relatorio-RC11-volume.csv");
      const csvStarted = performance.now();
      await download(page, "csv", file);
      const csvMs = performance.now() - csvStarted;
      const parsed = parseCsv(file);
      assert.equal(parsed.length, 10000);
      assert.equal(new Set(parsed.map((r) => r.id)).size, 10000);
      assert.equal(
        parsed.reduce((n, r) => n + BigInt(r.fluxo_brl.replace(",", "")), 0n),
        -10000n,
      );
      await page
        .locator("#report-filter [name=category]")
        .selectOption("Mercado");
      await page.locator("#report-generate").click();
      await page
        .locator("main")
        .getByText("180 registros no recorte", { exact: false })
        .waitFor();
      const pdf = path.join(destination, "Relatorio-RC11-longo.pdf");
      await download(page, "pdf", pdf);
      const txt = parsePdf(pdf);
      const pages = txt.split("\f").filter((x) => x.trim());
      assert(pages.length > 2);
      for (let i = 0; i < 180; i++)
        assert.equal(
          txt.match(new RegExp("Linha " + String(i).padStart(5, "0"), "g"))
            ?.length,
          1,
        );
      for (const [index, p] of pages.entries())
        assert(p.includes("Página " + (index + 1) + " / " + pages.length));
      execFileSync("pdftoppm", [
        "-f",
        String(pages.length),
        "-l",
        String(pages.length),
        "-r",
        "92",
        "-png",
        "-singlefile",
        pdf,
        path.join(destination, "PDF-RC11-longo-final"),
      ]);
      await page.locator("[name=first]").fill("2025-01-01");
      await page.locator("[name=last]").fill("2025-01-31");
      await page.locator("#report-generate").click();
      await page
        .locator("main")
        .getByText("Nenhum lançamento neste recorte.", { exact: true })
        .waitFor();
      const empty = path.join(destination, "Relatorio-RC11-vazio.pdf");
      await download(page, "pdf", empty);
      const emptyText = parsePdf(empty);
      assert.equal(emptyText.split("\f").filter((x) => x.trim()).length, 1);
      assert.match(emptyText, /Nenhum lançamento neste recorte/);
      return {
        rows: parsed.length,
        renderMs,
        csvMs,
        longEntries: 180,
        pdfPages: pages.length,
        emptyPages: 1,
      };
    },
  );
}
module.exports = { exerciseReports };
