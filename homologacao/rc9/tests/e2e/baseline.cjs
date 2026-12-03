// Reproduz defeitos no HTML RC8 fornecido, em sessão temporária.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { chromium } = require(process.env.CED_PLAYWRIGHT || "playwright-core");
const fixture = fs.readFileSync(process.env.CED_BASELINE);
const server = http.createServer((req, res) => {
  if (req.url !== "/") return res.writeHead(404).end();
  res
    .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end(fixture);
});
(async () => {
  let browser;
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const executablePath =
      process.env.CED_BROWSER_EXECUTABLE ||
      (process.env.CED_BROWSER_PACKAGE
        ? await require(
            process.env.CED_BROWSER_PACKAGE,
          ).default.executablePath()
        : undefined);
    browser = await chromium.launch({ executablePath });
    const page = await browser.newPage({
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
    await page.goto("http://localhost:" + server.address().port);
    await page.locator(".brand small").waitFor();
    assert.equal(await page.locator(".brand small").innerText(), "v1.7.0-rc.8");
    const expectedColor = await page
      .locator(".eyebrow")
      .evaluate((el) => getComputedStyle(el).color);
    assert.equal(expectedColor, "rgb(75, 213, 170)");
    await page.locator("#projection-date").fill("10000-01-01");
    const heading = await page.locator("main h1").innerText();
    assert.match(heading, /Não foi possível abrir esta tela/);
    const report = {
      browser: browser.version(),
      version: "1.7.0-rc.8",
      cases: [
        {
          name: "Cor fixa do título auxiliar",
          observed: expectedColor,
          status: "reproduzido",
        },
        {
          name: "Ano fora do intervalo no controle de projeção",
          input: "10000-01-01",
          observed: heading,
          status: "reproduzido",
        },
      ],
    };
    if (process.env.CED_BASELINE_BROWSER_JSON)
      fs.writeFileSync(
        process.env.CED_BASELINE_BROWSER_JSON,
        JSON.stringify(report, null, 2) + "\n",
      );
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})();
