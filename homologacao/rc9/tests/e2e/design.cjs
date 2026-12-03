const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function selectPalette(page, palette, mode) {
  await page.locator("nav [data-tab=ajustes]").click();
  await page.locator("#theme-picker").selectOption(mode);
  await page.waitForFunction(
    (mode) => document.documentElement.dataset.theme === mode,
    mode,
  );
  await page.locator("#palette-picker").selectOption(palette);
  await page.waitForFunction(
    (palette) => document.documentElement.dataset.palette === palette,
    palette,
  );
}

async function exerciseDesign({ browser, url, addEntry, check, destination }) {
  await check(
    "Cinco paletas, navegação responsiva e auditoria axe",
    "Paletas persistem e mantêm valores, controles acessíveis e ausência de overflow.",
    async () => {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
      await page.goto(url);
      await addEntry(
        page,
        "Compra sintética em categoria de planejamento com descrição longa",
        "saida",
        "175.29",
        "2026-12-03",
        "realizado",
      );
      const themes = [
        ["esmeralda", "dark"],
        ["midnight", "dark"],
        ["ocean", "dark"],
        ["minimal", "light"],
        ["slate", "light"],
      ];
      const views = [
        "resumo",
        "lancamentos",
        "agenda",
        "limites",
        "relatorios",
        "investimentos",
        "ajustes",
      ];
      const findings = [];
      const captures = [];
      for (const [palette, mode] of themes) {
        await selectPalette(page, palette, mode);
        for (const view of views) {
          await page.locator("nav [data-tab=" + view + "]").click();
          if (view === "resumo")
            assert.match(await page.locator("main").innerText(), /175,29/);
          if (view === "relatorios") {
            await page.locator("#report-generate").click();
            await page.locator("[data-report-total=closing]").waitFor();
          }
          for (const width of [320, 360, 390, 768, 1024, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            const seen = await page.evaluate(() => ({
              width: document.documentElement.scrollWidth,
              nav: [...document.querySelectorAll("nav button")].every(
                (btn) => btn.getBoundingClientRect().right <= innerWidth,
              ),
            }));
            assert(
              seen.width <= width && seen.nav,
              palette +
                "/" +
                view +
                " em " +
                width +
                "px: " +
                JSON.stringify(seen),
            );
            if (width === 390 || width === 1440) {
              const filename = `Design-${palette}-${view}-${width}.png`;
              await page.screenshot({ path: path.join(destination, filename) });
              captures.push(filename);
            }
          }
          await page.addScriptTag({
            path: require.resolve("axe-core/axe.min.js"),
          });
          const results = await page.evaluate(async () => {
            const result = await globalThis.axe.run({
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
            });
            return result.violations.map((x) => ({
              id: x.id,
              impact: x.impact,
              elements: x.nodes.map((n) => n.target),
            }));
          });
          if (results.length) findings.push({ palette, view, results });
        }
        await page.locator("#open-diagnostics").click();
        await page.locator("main h1").waitFor();
        await page.screenshot({
          path: path.join(destination, `Design-${palette}-diagnostico.png`),
        });
        await page.locator("#settings-back").click();
        await page.locator("nav [data-tab=lancamentos]").click();
        await page.locator("#new").click();
        await page.locator("#editor[open]").waitFor();
        await page.screenshot({
          path: path.join(destination, `Design-${palette}-formulario.png`),
        });
        await page.keyboard.press("Escape");
        await page.reload();
        await page.locator(".brand").waitFor();
        assert.equal(
          await page.locator("html").getAttribute("data-palette"),
          palette,
        );
      }
      await context.close();
      fs.writeFileSync(
        path.join(destination, "design-axe.json"),
        JSON.stringify(findings, null, 2) + "\n",
      );
      assert(
        !findings.some((x) =>
          x.results.some((v) => ["critical", "serious"].includes(v.impact)),
        ),
        "Axe encontrou falhas sérias ou críticas. Consulte design-axe.json.",
      );
      return {
        palettes: themes.length,
        viewports: 6,
        screenshots: captures.length + 10,
        findings: findings.length,
      };
    },
  );
}
module.exports = { exerciseDesign };
