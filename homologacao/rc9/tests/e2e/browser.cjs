const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require(process.env.CED_PLAYWRIGHT || "playwright-core");
const base = path.resolve(__dirname, "../../dist/pwa");
const destination = path.resolve(
  process.env.CED_BROWSER_EVIDENCE || "browser-results",
);
fs.mkdirSync(destination, { recursive: true });
const evidence = {
  checks: [],
  browser: null,
  commit:
    process.env.CED_QA_COMMIT ||
    require("node:child_process")
      .execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" })
      .trim(),
  buildSha256: require("node:crypto")
    .createHash("sha256")
    .update(fs.readFileSync(path.join(base, "index.html")))
    .digest("hex"),
};
let servedBuild = "rc10";
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname.startsWith("/legacy/") && process.env.CED_LEGACY_DIST) {
    const oldRoot = path.resolve(process.env.CED_LEGACY_DIST);
    const candidate = path.resolve(oldRoot, pathname.slice("/legacy/".length));
    if (
      !candidate.startsWith(oldRoot + path.sep) ||
      !fs.existsSync(candidate) ||
      !fs.statSync(candidate).isFile()
    ) {
      res.writeHead(404).end();
      return;
    }
    const extension = path.extname(candidate);
    res.writeHead(200, {
      "Content-Type":
        {
          ".html": "text/html; charset=utf-8",
          ".js": "application/javascript",
          ".css": "text/css",
        }[extension] || "application/octet-stream",
    });
    res.end(fs.readFileSync(candidate));
    return;
  }
  const name = pathname.replace(/^\/(?:Contas-em-Dia\/)?/, "") || "index.html";
  const types = {
    "index.html": "text/html; charset=utf-8",
    "sw.js": "application/javascript",
    "manifest.webmanifest": "application/manifest+json",
    "icon.svg": "image/svg+xml",
    "icon-192.png": "image/png",
    "icon-512.png": "image/png",
  };
  if (!Object.hasOwn(types, name) || !fs.existsSync(path.join(base, name))) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": types[name],
    "Cache-Control": "no-cache",
  });
  const file = fs.readFileSync(path.join(base, name));
  if (servedBuild === "update" && name === "index.html") {
    res.end(file.toString().replaceAll("1.7.0-rc.15", "1.7.0-rc.16-preview"));
  } else if (servedBuild === "update" && name === "sw.js") {
    res.end(
      file
        .toString()
        .replace(
          /(const CACHE = PREFIX \+ ["'][a-f0-9]+)(["'])/,
          "$1-update-fixture$2",
        ),
    );
  } else {
    res.end(file);
  }
});

async function check(name, expected, run) {
  const entry = { name, expected };
  evidence.checks.push(entry);
  try {
    entry.observed = await run();
    entry.status = "aprovado";
  } catch (error) {
    entry.observed = error.message;
    entry.status = "falhou";
    throw error;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitUntil(checkFn) {
  for (let i = 0; i < 80; i++) {
    if (await checkFn()) return;
    await sleep(75);
  }
  throw Error("Condição não observada em 6 s");
}

async function addEntry(page, title, type, amount, date, status) {
  await page.locator("#new").click();
  const form = page.locator("#entry-form");
  await form.locator("[name=title]").fill(title);
  await form.locator("[name=type]").selectOption(type);
  await form.locator("[name=amount]").fill(amount);
  await form.locator("[name=date]").fill(date);
  await form.locator("[name=status]").selectOption(status);
  await form.locator("button.primary").last().click();
  await page.locator("#editor").waitFor({ state: "hidden" });
}

function contrast(foreground, background) {
  const lum = (channels) =>
    channels
      .map((channel) => {
        const s = channel / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
  return (
    (Math.max(lum(foreground), lum(background)) + 0.05) /
    (Math.min(lum(foreground), lum(background)) + 0.05)
  );
}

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
    browser = await chromium.launch({ executablePath, headless: true });
    evidence.browser = browser.version();
    const url = "http://localhost:" + server.address().port + "/Contas-em-Dia/";
    const context = await browser.newContext({
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // O relógio fixa a data do fixture sem alterar o armazenamento ou as respostas do servidor.
    await page.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
    await check(
      "Navegação no subdiretório e versão",
      "Tela inicial exibe 1.7.0-rc.15 e saldo vazio",
      async () => {
        await page.goto(url);
        await page.locator(".brand small").waitFor();
        assert.equal(
          await page.locator(".brand small").innerText(),
          "v1.7.0-rc.15",
        );
        assert.match(
          await page.locator(".balance-grid .highlight strong").innerText(),
          /0,00/,
        );
        return {
          route: new URL(page.url()).pathname,
          version: await page.locator(".brand small").innerText(),
        };
      },
    );
    await check(
      "Conciliação pela interface com gravação real",
      "Disponível 2.573,91; previsto até 10/12: 2.573,90; cartões 3.000,00 / 626,09 / 300,00",
      async () => {
        await addEntry(
          page,
          "Saldo anterior",
          "entrada",
          "500",
          "2026-11-30",
          "realizado",
        );
        await addEntry(
          page,
          "Salário teste",
          "entrada",
          "3000",
          "2026-12-02",
          "realizado",
        );
        await addEntry(
          page,
          "Mercado teste",
          "saida",
          "175.29",
          "2026-12-03",
          "realizado",
        );
        await addEntry(
          page,
          "Conta teste",
          "saida",
          "450.80",
          "2026-12-03",
          "realizado",
        );
        await addEntry(
          page,
          "Aporte teste",
          "investimento",
          "300",
          "2026-12-03",
          "realizado",
        );
        await addEntry(
          page,
          "Centavo futuro",
          "saida",
          "0.01",
          "2026-12-10",
          "previsto",
        );
        await page.locator("#projection-date").fill("2026-12-10");
        const available = await page.locator(".highlight strong").innerText();
        const projected = await page
          .locator(".forecast-card strong")
          .innerText();
        const monthly = await page
          .locator(".month-cards strong")
          .allTextContents();
        assert.deepEqual(
          [available, projected, ...monthly].map((text) =>
            text.replace(/^R\$\s+/, ""),
          ),
          ["2.573,91", "2.573,90", "3.000,00", "626,09", "300,00"],
        );
        return { available, projected, monthly };
      },
    );
    await check(
      "Data de projeção inválida preserva a tela",
      "Ano 10000 e data anterior a hoje rejeitados",
      async () => {
        const field = page.locator("#projection-date");
        for (const date of ["10000-01-01", "2026-12-02"]) {
          await field.fill(date);
          assert.equal(await field.inputValue(), "2026-12-10");
        }
        assert.match(
          await page.locator(".forecast-card strong").innerText(),
          /2\.573,90/,
        );
        return { retainedDate: await field.inputValue() };
      },
    );
    await check(
      "Reload preserva saldo no IndexedDB",
      "2.573,91 depois de recarregar e modo IndexedDB mostrado",
      async () => {
        await page.reload();
        await page.locator(".highlight strong").waitFor();
        assert.match(
          await page.locator(".highlight strong").innerText(),
          /2\.573,91/,
        );
        await page.locator("nav [data-tab=ajustes]").click();
        const storage = await page.getByText(/Armazenamento:/).innerText();
        assert.match(storage, /IndexedDB transacional/);
        await page.locator("nav [data-tab=resumo]").click();
        return {
          storage,
          balance: await page.locator(".highlight strong").innerText(),
        };
      },
    );
    await check(
      "Modo automático e claro/escuro explícitos",
      "Contraste mínimo 4,5:1 em quatro combinações",
      async () => {
        const results = [];
        for (const [mode, preferred] of [
          ["auto", "light"],
          ["auto", "dark"],
          ["light", "dark"],
          ["dark", "light"],
        ]) {
          await page.emulateMedia({ colorScheme: preferred });
          await page.locator("nav [data-tab=ajustes]").click();
          await page.locator("#theme-picker").selectOption(mode);
          await waitUntil(
            async () =>
              (await page.locator("html").getAttribute("data-theme")) === mode,
          );
          await page.locator("nav [data-tab=resumo]").click();
          const colors = await page.locator(".eyebrow").evaluate((el) => {
            const numbers = (value) => value.match(/[\d.]+/g).map(Number);
            const fg = numbers(getComputedStyle(el).color);
            let p = el;
            while (p) {
              const bg = numbers(getComputedStyle(p).backgroundColor);
              if (bg.length === 3 || bg[3] === 1) return [fg, bg.slice(0, 3)];
              p = p.parentElement;
            }
            throw Error("Fundo sólido indisponível");
          });
          const ratio = contrast(...colors);
          assert(ratio >= 4.5, `contraste ${mode}/${preferred}: ${ratio}`);
          results.push({ mode, preferred, ratio });
        }
        return results;
      },
    );
    await check(
      "Larguras do resumo e abertura por teclado",
      "Sem overflow horizontal entre 320 e 1440 px; foco na descrição",
      async () => {
        const widths = [];
        await page.waitForFunction(
          () => !document.querySelector("#toast")?.classList.contains("show"),
        );
        for (const width of [320, 360, 390, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const actual = await page.evaluate(
            () => document.documentElement.scrollWidth,
          );
          assert(
            actual <= width,
            `${width}px: largura do documento ${actual}px`,
          );
          const menu = await page.locator("nav").evaluate((el) => ({
            fullyVisible: [...el.querySelectorAll("button")].every((button) => {
              const bounds = button.getBoundingClientRect();
              return (
                bounds.left >= 0 &&
                bounds.right <= innerWidth &&
                bounds.height >= 44
              );
            }),
          }));
          assert.equal(
            menu.fullyVisible,
            true,
            `menu cortado ou alvo pequeno em ${width}px`,
          );
          widths.push({ width, actual, ...menu });
          if (width === 390 || width === 1440)
            await page.screenshot({
              path: path.join(destination, `Resumo-RC11-${width}.png`),
              fullPage: true,
            });
        }
        await page.locator("#new").focus();
        await page.keyboard.press("Enter");
        assert.equal(
          await page.evaluate(() => document.activeElement.name),
          "title",
        );
        await page.keyboard.press("Escape");
        await page.locator("#editor").waitFor({ state: "hidden" });
        return widths;
      },
    );
    await check(
      "Reabertura offline no subdiretório",
      "Service Worker ativo; saldo 2.573,91 e versão visível offline",
      async () => {
        await page.waitForFunction(
          () => !!navigator.serviceWorker.controller,
          null,
          { timeout: 8000 },
        );
        await context.setOffline(true);
        await page.reload();
        await page.locator(".highlight strong").waitFor();
        const balance = await page.locator(".highlight strong").innerText();
        assert.match(balance, /2\.573,91/);
        assert.match(await page.locator("#online").innerText(), /Offline/);
        return {
          balance,
          version: await page.locator(".brand small").innerText(),
        };
      },
    );
    await context.setOffline(false);
    await require("./flows.cjs").exerciseFlows({
      page,
      context,
      url,
      check,
      addEntry,
      waitUntil,
    });
    await check(
      "Atualização e rollback pelo Service Worker",
      "Versão em espera até confirmação; atualização e reversão preservam o saldo",
      async () => {
        const snapshot = await page.evaluate(async () => {
          const req = indexedDB.open("contas-em-dia-finance-v1");
          const db = await new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          const get = db.transaction("state").objectStore("state").get("head");
          const head = await new Promise((resolve, reject) => {
            get.onsuccess = () => resolve(get.result);
            get.onerror = () => reject(get.error);
          });
          db.close();
          return head.revision;
        });
        const apply = async (fixture, expected) => {
          servedBuild = fixture;
          await page.evaluate(async () => {
            await (await navigator.serviceWorker.getRegistration()).update();
          });
          await page.waitForFunction(
            async () =>
              !!(await navigator.serviceWorker.getRegistration())?.waiting,
          );
          const prev = await page.locator(".brand small").innerText();
          assert.notEqual(prev, expected);
          if (await page.locator("#settings-back").count())
            await page.locator("#settings-back").click();
          await page.locator("nav [data-tab=resumo]").click();
          await page.locator("nav [data-tab=ajustes]").click();
          page.once("dialog", (dialog) => dialog.accept());
          await page.locator("#check-update").click();
          await waitUntil(
            async () =>
              (await page
                .locator(".brand small")
                .textContent({ timeout: 3000 })) === expected,
          );
          assert.match(
            await page.locator(".highlight strong").innerText(),
            /2\.573,92/,
          );
        };
        await apply("update", "v1.7.0-rc.16-preview");
        await apply("rc10", "v1.7.0-rc.15");
        return {
          heldForConfirmation: true,
          rollback: "v1.7.0-rc.15",
          revisionBefore: snapshot,
          balance: await page.locator(".highlight strong").innerText(),
        };
      },
    );
    await check(
      "Erros de JavaScript no navegador",
      "Sem exceções não tratadas durante os fluxos",
      () => {
        assert.deepEqual(errors, []);
        return errors;
      },
    );
    const { injectedFailures, nativeQuota } = require("./persistence.cjs");
    await injectedFailures({ page, check });
    await nativeQuota({ page, context, url, evidence });
    // A origem alternativa mantém a fixture OPFS fora do teste de quota e da sessão principal.
    const filePage = await context.newPage();
    await filePage.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
    await filePage.goto(url.replace("localhost", "127.0.0.1"));
    await filePage.locator(".brand").waitFor();
    const {
      browserFileBackup,
      compatibleBackups,
    } = require("./backup-files.cjs");
    await browserFileBackup({ page: filePage, check, waitUntil, addEntry });
    await compatibleBackups({ page: filePage, check });
    await filePage.close();

    const reportsContext = await browser.newContext({
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    const reportsPage = await reportsContext.newPage();
    await reportsPage.clock.setFixedTime(new Date("2026-12-03T15:00:00Z"));
    await reportsPage.goto(url);
    await reportsPage.locator(".brand").waitFor();
    await require("./reports.cjs").exerciseReports({
      context: reportsContext,
      page: reportsPage,
      url,
      check,
      destination,
    });
    await reportsContext.close();

    const { migrateLegacy, exerciseBudget } = require("./budget-migration.cjs");
    await exerciseBudget({ browser, url, check, destination });
    await migrateLegacy({ browser, url, addEntry, check, destination });

    await require("./portfolio.cjs").exercisePortfolio({
      browser,
      url,
      addEntry,
      check,
      destination,
    });
    await require("./design.cjs").exerciseDesign({
      browser,
      url,
      addEntry,
      check,
      destination,
    });
    await require("./pwa-agenda.cjs").checkPwaAgenda({
      browser,
      url,
      addEntry,
      check,
    });
    evidence.checks.push({
      name: "Instalação física Windows e Android",
      expected: "Instala e reabre em modo standalone em dispositivos reais.",
      status: "bloqueado",
      observed: {
        reason: "O ambiente disponível é Chromium automatizado em Linux.",
      },
    });
    const picker = {
      name: "Seletor nativo de arquivo para backup automático",
      expected:
        "Somente arquivo sintético autorizado, gravado e relido após nova alteração.",
    };
    evidence.checks.push(picker);
    const headless = await page.evaluate(async () => {
      const btn = document.createElement("button");
      btn.id = "qa-picker";
      btn.textContent = "Teste do seletor de arquivos";
      document.body.prepend(btn);
      btn.onclick = async () => {
        try {
          await window.showSaveFilePicker({
            suggestedName: "ced-qa-sintetico.json",
          });
          btn.dataset.result = "selecionado";
        } catch (error) {
          btn.dataset.result = error.name;
        }
      };
      return typeof window.showSaveFilePicker;
    });
    await page.locator("#qa-picker").click();
    await page
      .waitForFunction(
        () => !!document.querySelector("#qa-picker")?.dataset.result,
        null,
        { timeout: 1500 },
      )
      .catch(() => {});
    picker.status = "bloqueado";
    picker.observed = {
      api: headless,
      result: await page.locator("#qa-picker").getAttribute("data-result"),
      reason:
        "Seleção e permissão de um arquivo externo exigem confirmação em navegador com interface.",
    };
    await context.close();
  } catch (error) {
    evidence.error = error.stack;
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.close();
    fs.writeFileSync(
      path.join(destination, "browser.json"),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(JSON.stringify(evidence, null, 2));
  }
})();
