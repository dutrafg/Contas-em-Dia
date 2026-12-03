const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { exportData, fillBackup } = require("./flows.cjs");

// Exercita os dois aplicativos no mesmo site para preservar a chave local histórica.
async function migrateLegacy({ browser, url, addEntry, check, destination }) {
  await check(
    "Migração real da main 1.6.8 na mesma origem",
    "Preserva conteúdo, configurações, parcelas, recorrências e origem legada após recarregar.",
    async () => {
      if (!process.env.CED_LEGACY_DIST)
        throw Error("Compile a main auditada e informe CED_LEGACY_DIST.");
      const context = await browser.newContext({
        serviceWorkers: "block",
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });
      try {
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
        await page.goto(new URL("/legacy/index.html", url).href);
        await addEntry(
          page,
          "Caixa legado",
          "entrada",
          "3000",
          "2026-12-01",
          "realizado",
        );
        await addEntry(
          page,
          "Despesa antiga",
          "saida",
          "175.29",
          "2026-12-02",
          "realizado",
        );
        await page.locator("#new").click();
        const form = page.locator("#entry-form");
        for (const [key, value] of Object.entries({
          title: "Parcelado antigo",
          amount: "0.29",
          date: "2026-12-03",
          installments: "2",
        })) {
          await form.locator("[name=" + key + "]").fill(value);
        }
        await form.locator("[name=status]").selectOption("previsto");
        await form.locator("button.primary").last().click();
        await page.locator("#editor").waitFor({ state: "hidden" });
        await page.locator("#new").click();
        await form.locator("[name=title]").fill("Série antiga");
        await form.locator("[name=amount]").fill("30");
        await form.locator("[name=date]").fill("2026-12-04");
        await form.locator("[name=status]").selectOption("previsto");
        await form.locator("[name=recurring]").check();
        await form.locator("button.primary").last().click();
        await page.locator("#editor").waitFor({ state: "hidden" });
        const legacy = await page.evaluate(() =>
          localStorage.getItem("contas-em-dia-v1"),
        );
        const original = JSON.parse(legacy);
        assert.equal(original.version, 1);
        assert.equal(original.items.filter((x) => x.installment).length, 2);
        assert.equal(original.recurring.length, 1);
        fs.writeFileSync(
          path.join(destination, "Fixture-main-1.6.8.json"),
          JSON.stringify(original, null, 2),
        );
        await page.goto(url);
        await page.locator(".brand").waitFor();
        assert.match(await page.locator("main").innerText(), /2\.824,71/);
        const current = await exportData(page);
        const map = new Map(current.items.map((x) => [x.id, x]));
        for (const entry of original.items) {
          const observed = map.get(entry.id);
          for (const [key, value] of Object.entries(entry))
            assert.deepEqual(observed?.[key], value);
        }
        assert.equal(current.items.length, original.items.length);
        assert.deepEqual(current.limits, original.limits);
        assert.deepEqual(current.uiPreferences, original.uiPreferences);
        await page.reload();
        await page.locator(".brand").waitFor();
        assert.deepEqual(await exportData(page), current);
        assert.equal(
          await page.evaluate(() => localStorage.getItem("contas-em-dia-v1")),
          legacy,
        );
        await page.goto(new URL("/legacy/index.html", url).href);
        await page.locator(".brand").waitFor();
        assert.equal(
          await page.evaluate(() => localStorage.getItem("contas-em-dia-v1")),
          legacy,
        );
        return {
          records: current.items.length,
          recurrences: current.recurring.length,
          installments: 2,
          closing: 282471,
          legacyBytes: Buffer.byteLength(legacy),
          legacyPreserved: true,
          idempotent: true,
        };
      } finally {
        await context.close();
      }
    },
  );
}

// Valida configuração e persistência reais pela interface, inclusive sem conexão.
async function exerciseBudget({ browser, url, check, destination }) {
  await check(
    "Orçamento semanal, mensal e remoção offline",
    "Saldo restante negativo, previsto separado, histórico íntegro e limite removido não reaparece.",
    async () => {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });
      try {
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
        await page.goto(url);
        await page.locator(".brand").waitFor();
        const data = structuredClone(
          require("../fixtures/backup-rc10-report.json"),
        );
        const pending = data.items.find((x) => x.id === "previsto");
        pending.category = "Mercado";
        pending.cents = 1000;
        delete pending.categoryId;
        await page.locator("nav [data-tab=ajustes]").click();
        page.once("dialog", (dialog) => dialog.accept());
        await fillBackup(page, data);
        await page.getByText("Backup restaurado", { exact: true }).waitFor();
        await page.locator("nav [data-tab=limites]").click();
        await page.locator('[data-limit="Mercado"]').fill("175");
        await page.locator('[data-weekly-limit="Mercado"]').fill("175");
        await page.locator(".save-all-limits").click();
        await page
          .getByText("Todos os limites foram salvos", { exact: true })
          .waitFor();
        assert.match(
          await page.locator(".limit-row").first().innerText(),
          /Restante\s+-R\$\s*0,29/,
        );
        assert.match(
          await page.locator(".limit-row").first().innerText(),
          /10,00 previsto/,
        );
        for (const width of [320, 390, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          if (width === 390 || width === 1440)
            await page.screenshot({
              path: path.join(destination, `Orcamento-${width}.png`),
              fullPage: true,
            });
        }
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        await context.setOffline(true);
        await page.reload();
        await page.locator("nav [data-tab=limites]").click();
        assert.equal(
          await page.locator('[data-weekly-limit="Mercado"]').inputValue(),
          "175",
        );
        await page.locator('[data-remove-limit="Mercado"]').click();
        await page.locator(".save-all-limits").click();
        await page
          .getByText("Todos os limites foram salvos", { exact: true })
          .waitFor();
        await page.reload();
        await page.locator("nav [data-tab=limites]").click();
        assert.equal(await page.locator('[data-limit="Mercado"]').count(), 0);
        assert.match(
          await page
            .getByRole("region", { name: "Histórico de gastos" })
            .innerText(),
          /175,29/,
        );
        await page.locator("#add-limit-category").selectOption("Mercado");
        await page.locator("#add-limit-row").click();
        await page.locator('[data-new-limit="Mercado"]').fill("180");
        await page.locator('[data-weekly-limit="Mercado"]').fill("100");
        await page.locator(".save-all-limits").click();
        await page
          .getByText("Todos os limites foram salvos", { exact: true })
          .waitFor();
        const saved = await exportData(page);
        assert.equal(
          saved.weeklyLimitCentsById[saved.categoryIds.Mercado],
          10000,
        );
        assert.equal(saved.limitCentsById[saved.categoryIds.Mercado], 18000);
        return {
          spentCents: 17529,
          remainingCents: -29,
          plannedCents: 1000,
          offline: true,
          reactivated: true,
        };
      } finally {
        await context.close();
      }
    },
  );
}
module.exports = { migrateLegacy, exerciseBudget };
