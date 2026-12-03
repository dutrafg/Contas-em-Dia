const assert = require("node:assert/strict");
const fs = require("node:fs");

async function downloadJson(page, selector) {
  const pending = page.waitForEvent("download");
  await page.locator(selector).click();
  const downloaded = await pending;
  return JSON.parse(fs.readFileSync(await downloaded.path(), "utf8"));
}

async function exportData(page) {
  await page.locator("nav [data-tab=ajustes]").click();
  return downloadJson(page, "#export");
}

async function fillBackup(page, data) {
  await page.locator("#import-file").setInputFiles({
    name: "fixture.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
}

async function exerciseFlows({
  page,
  context,
  url,
  check,
  addEntry,
  waitUntil,
}) {
  const entries = () => page.locator("nav [data-tab=lancamentos]").click();
  const settings = () => page.locator("nav [data-tab=ajustes]").click();
  const form = page.locator("#entry-form");
  const save = async () => {
    await form.locator("button.primary").last().click();
    await page.locator("#editor").waitFor({ state: "hidden" });
  };
  const edit = (title) =>
    page
      .getByRole("button", { name: "Editar " + title, exact: true })
      .first()
      .click();
  await check(
    "Edição, filtro e exclusão de lançamento",
    "Edita para 0,02, filtra saída prevista e exclui sem recriar",
    async () => {
      await entries();
      await edit("Centavo futuro");
      await form.locator("[name=amount]").fill("0.02");
      await save();
      await page.locator("#filter").selectOption("previsto");
      assert.match(await page.locator("#records").innerText(), /0,02/);
      await edit("Centavo futuro");
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator("#delete").click();
      await page.locator("#editor").waitFor({ state: "hidden" });
      const exported = await exportData(page);
      assert(!exported.items.some((i) => i.title === "Centavo futuro"));
      return { savedCents: 2, removed: true };
    },
  );
  await check(
    "Parcelas e fim do mês",
    "31/1 → 28/2 → 31/3; duas previsões canceladas, primeira realizada preservada",
    async () => {
      await entries();
      await page.locator("#new").click();
      for (const [key, val] of Object.entries({
        title: "Compra parcelada teste",
        amount: "0.29",
        date: "2027-01-31",
        installments: "3",
      })) {
        await form.locator(`[name=${key}]`).fill(val);
      }
      await form.locator("[name=status]").selectOption("realizado");
      await save();
      const original = (await exportData(page)).items.filter(
        (i) => i.title === "Compra parcelada teste",
      );
      assert.deepEqual(
        original.map((i) => [i.date, i.cents, i.status]),
        [
          ["2027-01-31", 29, "realizado"],
          ["2027-02-28", 29, "previsto"],
          ["2027-03-31", 29, "previsto"],
        ],
      );
      await entries();
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator("[data-cancel-installments]").first().click();
      await waitUntil(
        async () =>
          (await page.locator("[data-cancel-installments]").count()) === 0,
      );
      const remaining = (await exportData(page)).items.filter(
        (i) => i.title === "Compra parcelada teste",
      );
      assert.deepEqual(remaining, [original[0]]);
      return {
        dates: original.map((i) => i.date),
        preserved: remaining[0].date,
      };
    },
  );
  await check(
    "Recorrência, exceção de edição, exclusão e reabertura",
    "Dia 31 alinhado ao calendário; revisão não altera exceção nem recria exclusão",
    async () => {
      await entries();
      await page.locator("#new").click();
      for (const [key, val] of Object.entries({
        title: "Recorrência teste",
        amount: "1",
        date: "2027-01-31",
      })) {
        await form.locator(`[name=${key}]`).fill(val);
      }
      await form.locator("[name=status]").selectOption("previsto");
      await form.locator("[name=recurring]").check();
      await save();
      const current = await exportData(page);
      const series = current.recurring.find(
        (i) => i.title === "Recorrência teste",
      );
      const find = (state, date) =>
        state.items.find((i) => i.date === date && i.recurringId === series.id);
      for (const d of ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
        assert(find(current, d), d);
      await entries();
      const editDate = (id) =>
        page.locator("[data-edit=" + JSON.stringify(id) + "]").click();
      await editDate(find(current, "2027-03-31").id);
      await form.locator("[name=amount]").fill("1.01");
      await save();
      await editDate(find(current, "2027-02-28").id);
      await form.locator("[name=amount]").fill("2");
      await form.locator("[name=scope]").selectOption("future");
      await save();
      await editDate(find(current, "2027-04-30").id);
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator("#delete").click();
      await page.locator("#editor").waitFor({ state: "hidden" });
      const before = await exportData(page);
      await page.reload();
      await page.locator(".brand").waitFor();
      const after = await exportData(page);
      assert.equal(find(after, "2027-01-31").cents, 100);
      assert.equal(find(after, "2027-02-28").cents, 200);
      assert.equal(find(after, "2027-03-31").cents, 101);
      assert.equal(find(after, "2027-04-30"), undefined);
      assert.equal(find(after, "2027-05-31").cents, 200);
      assert.deepEqual(after.items, before.items);
      return {
        february: 200,
        exceptionMarch: 101,
        deletedApril: true,
        may: 200,
        idempotent: true,
      };
    },
  );
  await check(
    "Duas abas e conflito de revisão real",
    "A segunda aba não perde nem sobrescreve o lançamento salvo pela primeira",
    async () => {
      const other = await context.newPage();
      await other.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
      await other.goto(url);
      await other.locator(".brand").waitFor();
      await page.locator("nav [data-tab=resumo]").click();
      await addEntry(
        page,
        "Gravação vencedora teste",
        "entrada",
        "0.01",
        "2026-12-03",
        "realizado",
      );
      await other.locator("#new").click();
      const f = other.locator("#entry-form");
      await f.locator("[name=title]").fill("Gravação concorrente teste");
      await f.locator("[name=amount]").fill("0.02");
      await f.locator("button.primary").last().click();
      await other.getByText(/Conflito: outra aba/).waitFor();
      const saved = await exportData(page);
      assert(saved.items.some((i) => i.title === "Gravação vencedora teste"));
      assert(
        !saved.items.some((i) => i.title === "Gravação concorrente teste"),
      );
      await other.close();
      return { winnerPreserved: true, staleWriteRejected: true };
    },
  );
  await check(
    "Backup criptografado e restauração pelo formulário",
    "Senha incorreta preserva estado; senha correta restaura e mantém dados após reload",
    async () => {
      const password = "senha-sintetica-apenas-teste";
      const original = await exportData(page);
      const pending = page.waitForEvent("download");
      await page.locator("#export-encrypted").click();
      await page.locator("dialog[open] [name=password]").fill(password);
      await page.locator("dialog[open] [name=confirm]").fill(password);
      await page.locator("dialog[open] button[type=submit]").click();
      const backup = JSON.parse(
        fs.readFileSync(await (await pending).path(), "utf8"),
      );
      assert.equal(backup.format, "ced-encrypted-v1");
      assert(!JSON.stringify(backup).includes("Gravação vencedora teste"));
      await page.locator("nav [data-tab=resumo]").click();
      await addEntry(
        page,
        "Mudança antes da restauração",
        "entrada",
        "0.03",
        "2026-12-03",
        "realizado",
      );
      await settings();
      await fillBackup(page, backup);
      await page.locator("dialog[open] [name=password]").fill("senha-errada");
      await page.locator("dialog[open] button[type=submit]").click();
      await page.getByText("Senha incorreta ou backup alterado.").waitFor();
      assert.equal(
        (await exportData(page)).items.length,
        original.items.length + 1,
      );
      await fillBackup(page, backup);
      await page.locator("dialog[open] [name=password]").fill(password);
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator("dialog[open] button[type=submit]").click();
      await page.getByText("Backup restaurado", { exact: true }).waitFor();
      await page.reload();
      await page.locator(".brand").waitFor();
      const restored = await exportData(page);
      assert.deepEqual(restored.items, original.items);
      assert(restored.revision > original.revision);
      return {
        writtenItems: original.items.length,
        restoredItems: restored.items.length,
        wrongPasswordPreservedState: true,
      };
    },
  );
  await check(
    "Importação inválida e texto inerte na interface",
    "Backup inválido rejeitado sem gravar; marcação de teste aparece como texto",
    async () => {
      const original = await exportData(page);
      await fillBackup(page, {
        ...original,
        items: [...original.items, { id: "invalido", cents: 1.25 }],
      });
      await page.getByText(/lançamento inválido ou repetido/).waitFor();
      const after = await exportData(page);
      assert.equal(after.revision, original.revision);
      const marker = "<b data-qa-inerte>Texto teste</b>";
      const next = {
        ...original,
        items: [
          ...original.items,
          {
            id: "fixture-markup",
            title: marker,
            date: "2026-12-03",
            type: "saida",
            category: "Outros",
            cents: 1,
            status: "previsto",
          },
        ],
      };
      page.once("dialog", (dialog) => dialog.accept());
      await fillBackup(page, next);
      await page.getByText("Backup restaurado", { exact: true }).waitFor();
      await page.locator("nav [data-tab=resumo]").click();
      assert.equal(await page.getByText(marker, { exact: true }).count(), 1);
      assert.equal(await page.locator("[data-qa-inerte]").count(), 0);
      return {
        invalidPreservedRevision: after.revision,
        markupRenderedAsText: true,
      };
    },
  );
  await check(
    "Limite removido não reaparece ao salvar",
    "Mercado sai dos limites, categoria permanece e novo limite continua após reload",
    async () => {
      await page.locator("nav [data-tab=limites]").click();
      await page.locator('[data-remove-limit="Mercado"]').click();
      await page.locator("#add-limit-category").selectOption("Moradia");
      await page.locator("#add-limit-row").click();
      await page.locator('[data-new-limit="Moradia"]').fill("125.29");
      await page.locator(".save-all-limits").click();
      await page.locator('[data-limit="Moradia"]').waitFor();
      await page.reload();
      await page.locator("nav [data-tab=limites]").click();
      assert.equal(await page.locator('[data-limit="Mercado"]').count(), 0);
      assert.equal(
        await page.locator('[data-limit="Moradia"]').inputValue(),
        "125.29",
      );
      const data = await exportData(page);
      assert(data.categories.includes("Mercado"));
      assert(!Object.hasOwn(data.limits, "Mercado"));
      assert.equal(data.limitCentsById[data.categoryIds.Moradia], 12529);
      return {
        marketCategoryRetained: true,
        marketLimitRemoved: true,
        newLimitCents: 12529,
      };
    },
  );
  await check(
    "Diagnóstico real e privacidade do JSON de suporte",
    "Testes IDB e WebCrypto OK e JSON sem canários sintéticos privados",
    async () => {
      await settings();
      await page.locator("#open-diagnostics").click();
      const report = await downloadJson(page, "#logs-report");
      assert(!JSON.stringify(report).includes("Gravação vencedora teste"));
      assert(!JSON.stringify(report).includes("senha-sintetica-apenas-teste"));
      const focused = report.checks.filter((c) =>
        /^(IDB |AES-GCM|RC4 SHA-256)/.test(c.id),
      );
      assert(focused.length >= 17);
      assert.deepEqual(
        focused.filter((c) => c.status !== "ok"),
        [],
      );
      const failed = report.checks.filter((c) => c.status === "fail");
      assert.deepEqual(failed, []);
      return {
        ok: report.checks.filter((c) => c.status === "ok").length,
        info: report.checks.filter((c) => c.status === "info").length,
        tested: focused.map((c) => c.id),
      };
    },
  );
}

module.exports = { exerciseFlows, exportData, fillBackup };
