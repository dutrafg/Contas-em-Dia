import test from "node:test";
import assert from "node:assert/strict";
import { auditSync, auditAsync } from "../src/core/audit.js";
import { exportLogs, records } from "../src/core/logger.js";

// Prepara apenas APIs do navegador usadas pelo diagnóstico, sem alterar dados reais.
function prepare() {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: false, userAgent: "Teste local" },
  });
  globalThis.window = {};
  globalThis.location = { protocol: "file:" };
}

// Usa um lançamento de exemplo para verificar integridade sem divulgar valores no JSON.
test("auditoria offline não trata falta de conexão ou acesso ao disco como falha", async () => {
  prepare();
  const data = {
    version: 1,
    items: [],
    limits: { Mercado: 0, "Cartão de crédito": 0 },
  };
  const checks = await auditAsync(data, "Nenhum arquivo vinculado");
  assert.ok(checks.length >= 20);
  assert.equal(checks.filter((item) => item.status === "fail").length, 0);
  assert.equal(checks.find((item) => item.id === "conexão").status, "info");
  assert.equal(
    checks.find((item) => item.id === "cache offline").status,
    "info",
  );
  const report = exportLogs(data, "", checks);
  assert.equal(report.checks.length, checks.length);
  assert.equal(report.version, 4);
  assert.equal(report.reportSchemaVersion, 4);
});

test("HTML aberto por content:// informa que o PWA exige hospedagem, sem falhar", async () => {
  prepare();
  let registrationAttempts = 0;
  globalThis.location = { protocol: "content:", origin: "null" };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      onLine: true,
      userAgent: "Teste local Android",
      serviceWorker: {
        getRegistration: async () => {
          registrationAttempts += 1;
          throw new Error("origem não permitida");
        },
      },
    },
  });

  const checks = await auditAsync({
    version: 1,
    items: [],
    limits: { Mercado: 0, "Cartão de crédito": 0 },
  });
  const pwaCheck = checks.find((item) => item.id === "registro do PWA");

  assert.equal(registrationAttempts, 0);
  assert.equal(pwaCheck.status, "info");
  assert.match(pwaCheck.detail, /HTTPS ou localhost/);
  assert.equal(checks.filter((item) => item.status === "fail").length, 0);
});

test("auditoria identifica identificadores repetidos", () => {
  prepare();
  const item = {
    id: "igual",
    title: "Teste",
    type: "saida",
    cents: 100,
    date: "2026-12-01",
    status: "realizado",
    category: "Mercado",
    notes: "",
  };
  const checks = auditSync({
    version: 1,
    items: [item, { ...item }],
    limits: { Mercado: 100 },
  });
  assert.equal(
    checks.find((entry) => entry.id === "identificadores únicos").status,
    "fail",
  );
});

test("diagnóstico não completa nem altera os dados recebidos", () => {
  prepare();
  const data = { version: 1, items: [], limits: { Mercado: 0 } };
  auditSync(data);
  assert.deepEqual(Object.keys(data).sort(), ["items", "limits", "version"]);
  assert.deepEqual(data.items, []);
  assert.equal(
    records().length,
    0,
    "cenários temporários não viram eventos de uso real",
  );
});
