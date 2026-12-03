const assert = require("node:assert/strict");

async function checkPwaAgenda({ browser, url, addEntry, check }) {
  await check(
    "Agenda cruza ano e PWA reabre offline na raiz e na subpasta",
    "Calendário e rótulos reconciliam fluxo misto. Manifest e ícones reais, caches por escopo e reload offline.",
    async () => {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });
      try {
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-12-31T15:00:00Z"));
        const root = new URL("/", url).href;
        await page.goto(root);
        await addEntry(
          page,
          "Receita na virada",
          "entrada",
          "10",
          "2026-12-31",
          "realizado",
        );
        await addEntry(
          page,
          "Despesa na virada",
          "saida",
          "0.01",
          "2026-12-31",
          "realizado",
        );
        await page.locator("nav [data-tab=agenda]").click();
        const mixed = page.locator('[data-date="2026-12-31"]');
        assert.match(await mixed.getAttribute("class"), /mixed/);
        assert.match(await mixed.getAttribute("aria-label"), /entrada e saída/);
        await page.locator("#next").click();
        await page.locator('[data-date="2027-01-01"]').waitFor();
        const scopes = [];
        for (const route of [root, url]) {
          await page.goto(route);
          await page.locator(".brand").waitFor();
          await page.waitForFunction(
            () => !!navigator.serviceWorker.controller,
          );
          const manifest = await page.evaluate(async () => {
            const location = document.querySelector("link[rel=manifest]").href;
            const data = await (await fetch(location)).json();
            const iconBytes = await Promise.all(
              data.icons.map(async (icon) => {
                const response = await fetch(new URL(icon.src, location));
                return response.ok
                  ? (await response.arrayBuffer()).byteLength
                  : 0;
              }),
            );
            return {
              scope: new URL(data.scope, location).pathname,
              display: data.display,
              iconBytes,
            };
          });
          assert.equal(manifest.display, "standalone");
          assert(manifest.iconBytes.every((count) => count > 0));
          scopes.push(manifest.scope);
          await context.setOffline(true);
          try {
            await page.reload();
            await page.locator(".brand").waitFor();
            assert.match(await page.locator("main").innerText(), /9\.99|9,99/);
          } finally {
            await context.setOffline(false);
          }
        }
        assert.notEqual(scopes[0], scopes[1]);
        const names = await page.evaluate(() => caches.keys());
        assert(names.some((key) => key.startsWith("contas-em-dia:/:")));
        assert(
          names.some((key) => key.startsWith("contas-em-dia:/Contas-em-Dia/:")),
        );
        return {
          scopes,
          mixedDay: "2026-12-31",
          nextMonth: "2027-01",
          availableCents: 999,
        };
      } finally {
        await context.close();
      }
    },
  );
}
module.exports = { checkPwaAgenda };
