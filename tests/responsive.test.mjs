import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import postcss from "postcss";

// Confere se a folha não acumula cópias dos mesmos componentes fora dos breakpoints.
test("CSS base possui uma regra por seletor e breakpoints claros", () => {
  const root = postcss.parse(
    fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8"),
  );
  const selectors = new Set();
  const duplicates = [];
  const breakpoints = [];
  root.walkRules((rule) => {
    if (rule.parent.type !== "root") return;
    if (selectors.has(rule.selector)) duplicates.push(rule.selector);
    selectors.add(rule.selector);
  });
  root.walkAtRules("media", (rule) => breakpoints.push(rule.params));
  assert.deepEqual(duplicates, []);
  for (const width of [1199, 760, 520, 2000]) {
    assert.ok(breakpoints.some((query) => query.includes(`${width}px`)));
  }
  assert.ok(selectors.has(".layout"));
  assert.ok(selectors.has(".calendar-layout"));
  assert.ok(selectors.has(".diagnostic-groups"));
});

// Confere o mesmo critério de colunas usado pelo diagnóstico em três larguras.
test("diagnóstico de layout reconhece celular, tablet e desktop", async () => {
  const { auditLayout } = await import("../src/core/audit.js");
  const main = { getBoundingClientRect: () => ({ width: 400 }) };
  const cards = {};
  const root = {
    querySelector: (selector) =>
      selector === "main" ? main : selector === ".month-cards" ? cards : null,
    querySelectorAll: () => [],
  };
  globalThis.window = { innerHeight: 800 };
  globalThis.document = {
    documentElement: { clientWidth: 390, scrollWidth: 390 },
    querySelector: () => ({}),
  };
  for (const [width, columns] of [
    [390, 1],
    [1000, 3],
    [1920, 3],
  ]) {
    document.documentElement.clientWidth = width;
    document.documentElement.scrollWidth = width;
    globalThis.getComputedStyle = () => ({
      gridTemplateColumns: Array(columns).fill("100px").join(" "),
    });
    const checks = auditLayout(root);
    assert.equal(
      checks.find((item) => item.id === "colunas do resumo mensal").status,
      "ok",
    );
    assert.equal(
      checks.find((item) => item.id === "rolagem horizontal").status,
      "ok",
    );
  }
});
