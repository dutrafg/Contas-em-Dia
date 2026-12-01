import test from "node:test";
import assert from "node:assert/strict";
import { initial, validate } from "../src/core/store.js";
import {
  addCategory,
  renameCategory,
  removeCategory,
  removeLimit,
  setLimit,
} from "../src/modules/categories.js";
import { used } from "../src/modules/finance.js";

// Confirma que o backup antigo recebe categorias sem perder seus lançamentos.
test("backup anterior recebe categorias e limites sem perder histórico", () => {
  const old = {
    version: 1,
    items: [
      {
        id: "a",
        title: "Teste",
        type: "saida",
        cents: 1000,
        date: "2026-12-01",
        status: "realizado",
        category: "Academia",
      },
    ],
    limits: { Mercado: 100 },
  };
  const restored = validate(old);
  assert.ok(restored.categories.includes("Academia"));
  assert.ok(restored.categories.includes("Mercado"));
  assert.equal(restored.items.length, 1);
});

// Garante que a renomeação preserve despesas e o limite já configurado.
test("categoria pode ser criada, renomeada com histórico e usada como limite", () => {
  const data = initial();
  addCategory(data, "  Academia  ");
  data.items.push({
    id: "b",
    category: "Academia",
    type: "saida",
    status: "realizado",
    date: "2026-12-01",
    cents: 3000,
  });
  setLimit(data, "Academia", "120.50");
  renameCategory(data, "Academia", "Treino");
  assert.equal(data.items[0].category, "Treino");
  assert.equal(data.limits.Treino, 120.5);
  assert.equal(used(data, "Treino", "2026-12"), 30);
  assert.throws(() => removeCategory(data, "Treino"), /lançamentos/);
});

test("não cria duplicatas e só remove categorias sem lançamentos", () => {
  const data = initial();
  assert.throws(() => addCategory(data, "mercado"), /já existe/);
  assert.throws(() => renameCategory(data, "Outros", "Novo"), /necessária/);
  addCategory(data, "Assinaturas");
  removeCategory(data, "Assinaturas");
  assert.ok(!data.categories.includes("Assinaturas"));
  assert.throws(() => setLimit(data, "Assinaturas", 30), /Selecione/);
});

test("tirar categoria do orçamento não apaga nem recria a categoria", () => {
  const data = initial();
  addCategory(data, "Academia");
  setLimit(data, "Academia", 300);
  removeLimit(data, "Academia");

  const loaded = validate(JSON.parse(JSON.stringify(data)));
  assert.ok(loaded.categories.includes("Academia"));
  assert.equal(Object.hasOwn(loaded.limits, "Academia"), false);
});

// O diagnóstico deve acompanhar criação, renomeação, exclusão e teto personalizado.
test("diagnóstico cobre as novas operações de categoria e limite", async () => {
  const { auditSync } = await import("../src/core/audit.js");
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: false },
  });
  globalThis.window = {};
  const checks = auditSync(initial());
  for (const id of [
    "criação sintética",
    "renomeação e histórico",
    "exclusão protegida",
    "novo teto sintético",
    "remoção de teto preserva categoria",
  ])
    assert.equal(checks.find((check) => check.id === id)?.status, "ok");
});
