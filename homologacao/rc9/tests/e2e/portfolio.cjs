const assert = require("node:assert/strict");
const path = require("node:path");
const { exportData } = require("./flows.cjs");

async function exercisePortfolio({
  browser,
  url,
  addEntry,
  check,
  destination,
}) {
  await check(
    "Investimentos reconciliam caixa, posição, meta e transferências após reload",
    "Caixa R$ 2.800,00 e posição R$ 1.210,00. Resgate acima da posição rejeitado.",
    async () => {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });
      try {
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
        await page.goto(url);
        await addEntry(
          page,
          "Caixa inicial",
          "entrada",
          "3000",
          "2026-12-01",
          "realizado",
        );
        await page.locator("nav [data-tab=investimentos]").click();
        const account = page.locator("#portfolio-account");
        await account.locator("[name=name]").fill("CDB 100% CDI");
        await account.locator("[name=goal]").fill("Reserva de emergência");
        await account.locator("[name=target]").fill("500");
        await account.locator(".primary").click();
        const event = page.locator("#portfolio-event");
        for (const [type, cents, balance] of [
          ["abertura", "1000", "1.000,00"],
          ["aporte", "300", "1.300,00"],
          ["rendimento", "10", "1.310,00"],
          ["resgate", "100", "1.210,00"],
        ]) {
          await event.locator("[name=type]").selectOption(type);
          await event.locator("[name=amount]").fill(cents);
          await event.locator(".primary").click();
          await page
            .locator("[data-patrimony=position]")
            .filter({ hasText: balance })
            .waitFor();
        }
        assert.match(
          await page.locator("[data-patrimony=cash]").innerText(),
          /2\.800,00/,
        );
        assert.match(
          await page.locator("[data-patrimony=total]").innerText(),
          /4\.010,00/,
        );
        await event.locator("[name=type]").selectOption("resgate");
        await event.locator("[name=amount]").fill("1210.01");
        await event.locator(".primary").click();
        await page
          .getByText("O resgate ultrapassa a posição disponível na data.", {
            exact: true,
          })
          .waitFor();
        await page.reload();
        await page.locator("nav [data-tab=investimentos]").click();
        assert.match(
          await page.locator("[data-patrimony=position]").innerText(),
          /1\.210,00/,
        );
        await page.setViewportSize({ width: 390, height: 900 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.screenshot({
          path: path.join(destination, "Investimentos-390.png"),
          fullPage: true,
        });
        await page.locator("nav [data-tab=relatorios]").click();
        await page.locator("#report-generate").click();
        await page
          .locator("[data-report-total=closing]")
          .filter({ hasText: "2.800,00" })
          .waitFor();
        assert.match(
          await page.locator("[data-report-total=entrada]").innerText(),
          /3\.000,00/,
        );
        assert.match(
          await page.locator("[data-report-total=resgate]").innerText(),
          /100,00/,
        );
        const saved = await exportData(page);
        assert.equal(saved.items.filter((x) => x.portfolioEventId).length, 2);
        assert.equal(saved.portfolio.events.length, 4);
        return {
          cashCents: 280000,
          positionCents: 121000,
          goalCents: 50000,
          totalCents: 401000,
          linkedEntries: 2,
        };
      } finally {
        await context.close();
      }
    },
  );
}
module.exports = { exercisePortfolio };
