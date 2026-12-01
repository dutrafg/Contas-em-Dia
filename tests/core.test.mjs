import test from "node:test";
import assert from "node:assert/strict";
import {
  balance,
  sum,
  used,
  availableToday,
  projectedBalance,
} from "../src/modules/finance.js";
import {
  validate,
  persist,
  read,
  recover,
  getLoadIssue,
  getQuarantinedData,
  KEY,
} from "../src/core/store.js";
import { isISODate, localISODate } from "../src/core/dates.js";
import { log, records, exportLogs } from "../src/core/logger.js";
const rec = (
  id,
  type,
  cents,
  date = "2026-12-01",
  status = "realizado",
  category = "Outros",
) => ({ id, type, cents, date, status, category, title: "teste" });
test("saldo ignora previstos e subtrai aportes", () => {
  let data = {
    items: [
      rec("a", "entrada", 200000),
      rec("b", "saida", 40000),
      rec("c", "investimento", 10000),
      rec("d", "saida", 90000, "2026-12-02", "previsto"),
    ],
  };
  assert.equal(balance(data), 1500);
  assert.equal(
    sum(
      data,
      "saida",
      "2026-12",
      data.items.filter((i) => i.status === "realizado"),
    ),
    400,
  );
});

// Valores somados em centavos não deixam um resíduo negativo de ponto flutuante.
test("saldo de centavos fecha em zero sem falso aviso negativo", () => {
  const data = {
    items: [
      rec("entrada", "entrada", 30),
      rec("despesa-a", "saida", 10),
      rec("despesa-b", "saida", 20),
    ],
  };
  assert.equal(balance(data), 0);
  assert.equal(availableToday(data, "2026-12-01"), 0);
  assert.equal(projectedBalance(data, "2026-12-01"), 0);
});
test("limite mensal usa somente despesas pagas da categoria", () => {
  let data = {
    items: [
      rec("a", "saida", 20000, "2026-12-01", "realizado", "Mercado"),
      rec("b", "saida", 30000, "2026-12-02", "previsto", "Mercado"),
      rec("c", "saida", 10000, "2026-11-30", "realizado", "Mercado"),
    ],
  };
  assert.equal(used(data, "Mercado", "2026-12"), 200);
});
test("saldo de hoje e saldo previsto tratam datas futuras separadamente", () => {
  const data = {
    items: [
      rec("a", "entrada", 200000, "2026-12-01"),
      rec("b", "saida", 40000, "2026-12-02"),
      rec("c", "saida", 90000, "2026-12-04", "previsto"),
      rec("d", "investimento", 10000, "2026-12-01"),
    ],
  };
  assert.equal(availableToday(data, "2026-12-01"), 1900);
  assert.equal(projectedBalance(data, "2026-12-03"), 1500);
  assert.equal(projectedBalance(data, "2026-12-04"), 600);
});
test("datas locais não dependem da linguagem e rejeitam dias inexistentes", () => {
  assert.equal(localISODate(new Date(2026, 11, 1)), "2026-12-01");
  assert.equal(isISODate("2024-02-29"), true);
  assert.equal(isISODate("2025-02-29"), false);
  assert.equal(isISODate("2026-13-01"), false);
});
test("logs guardam estado técnico sem valores ou descrições financeiras", () => {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
  log("finance", "entry_created", "info", {
    type: "saida",
    status: "realizado",
    title: "compra confidencial",
    cents: 123456,
    message: "R$ 1.234,56",
  });
  const entry = records().at(-1);
  assert.deepEqual(entry.details, {
    type: "saida",
    status: "realizado",
    message: "Erro interno; detalhes livres foram ocultados por privacidade",
  });
  assert.doesNotMatch(JSON.stringify(entry), /confidencial|1\.234,56|123456/);
});
test("histórico de logs corrompido não interrompe a abertura do relatório", () => {
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ inválido: true }),
    setItem() {},
    removeItem() {},
  };
  assert.deepEqual(records(), []);
});
test("backup rejeita lançamento malformado", () => {
  assert.throws(() =>
    validate({ version: 1, items: [rec("a", "saida", -10)], limits: {} }),
  );
  assert.throws(() =>
    validate({
      version: 1,
      items: [rec("data-ruim", "saida", 100, "2026-02-30")],
      limits: {},
    }),
  );
});
test("persistência restaura dados válidos", () => {
  let map = new Map();
  globalThis.localStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  let data = {
    version: 1,
    items: [rec("x", "entrada", 15000)],
    limits: { Mercado: 100 },
    updatedAt: null,
  };
  assert.equal(persist(data), true);
  assert.equal(read().items[0].cents, 15000);
});

// Uma falha de armazenamento não altera a data de atualização em memória.
test("falha ao salvar restaura updatedAt ao valor anterior", () => {
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ version: 1, items: [], limits: {} }),
    setItem: () => {
      throw new Error("quota exceeded");
    },
    removeItem() {},
  };
  const data = {
    version: 1,
    items: [],
    limits: {},
    updatedAt: "2026-11-30T12:00:00.000Z",
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.throws(() => persist(data));
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(data.updatedAt, "2026-11-30T12:00:00.000Z");
});

// Confere se o relatório técnico recebe a situação do backup sem incluir dados de conta.
test("relatório JSON inclui o estado persistente e seguro do backup", () => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true, userAgent: "Teste" },
  });
  globalThis.window = {
    innerWidth: 400,
    innerHeight: 800,
    devicePixelRatio: 2,
  };
  globalThis.location = { protocol: "https:" };
  const report = exportLogs(
    { version: 1, items: [], limits: {}, categories: [], updatedAt: null },
    "Arquivo vinculado",
    [],
    {
      linked: true,
      permissionExpired: true,
      lastSuccessfulWriteAt: "2026-12-01T12:00:00.000Z",
      lastError: "NotAllowedError",
    },
  );
  assert.deepEqual(report.summary.backup, {
    linked: true,
    permissionExpired: true,
    lastSuccessfulWriteAt: "2026-12-01T12:00:00.000Z",
    lastWriteFailed: true,
  });
  assert.doesNotMatch(JSON.stringify(report), /NotAllowedError/);
});

// Confere que dados ilegíveis são preservados e bloqueiam qualquer sobrescrita.
test("dados locais ilegíveis são guardados e exigem recuperação antes de salvar", () => {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
  const raw = JSON.stringify({
    version: 1,
    limits: { Mercado: 100 },
    categories: ["Outros", "Mercado"],
    items: [
      rec("ok", "entrada", 1000),
      rec("inválido", "saida", 100, "2026-13-45"),
    ],
  });
  map.set(KEY, raw);

  assert.equal(read().items.length, 0);
  assert.ok(getLoadIssue());
  assert.equal(getQuarantinedData(), raw);
  assert.throws(
    () => persist({ version: 1, items: [], limits: {} }),
    /Importe um backup/,
  );
  assert.equal(map.get(KEY), raw, "os dados originais não são sobrescritos");

  const restored = recover({
    version: 1,
    items: [rec("restaurado", "entrada", 1000)],
    limits: { Mercado: 100 },
  });
  assert.equal(restored.items.length, 1);
  assert.equal(getLoadIssue(), null);
  assert.equal(getQuarantinedData(), null);
  assert.equal(read().items[0].id, "restaurado");
});

// Rejeita estruturas de parcela/recorrência e IDs duplicados antes da importação.
test("backup rejeita metadados de parcela, série e IDs maliciosos", () => {
  const valid = {
    version: 1,
    items: [rec("um", "saida", 1000)],
    limits: {},
    recurring: [],
  };
  assert.throws(
    () =>
      validate({
        ...valid,
        items: [
          {
            ...valid.items[0],
            installment: { index: "<img>", total: 3, groupId: "x" },
          },
        ],
      }),
    /parcelas inválidos/,
  );
  assert.throws(
    () =>
      validate({
        ...valid,
        recurring: [
          {
            id: "s",
            title: "x",
            type: 'saida" onmouseover="x',
            cents: 100,
            category: "Outros",
            anchor: "2026-12-01",
            paused: false,
            endedAt: null,
            excluded: [],
          },
        ],
      }),
    /recorrência inválida/,
  );
  assert.throws(
    () =>
      validate({ ...valid, items: [valid.items[0], { ...valid.items[0] }] }),
    /inválido ou repetido/,
  );
});

// Mantém compatibilidade com séries de backups criados antes dos metadados novos.
test("backup antigo de recorrência recebe padrões sem perder a série", () => {
  const legacy = {
    version: 1,
    items: [],
    limits: {},
    recurring: [
      {
        id: "mensal-antiga",
        title: "Conta",
        type: "saida",
        cents: 1000,
        category: "Contas",
        anchor: "2026-12-01",
      },
    ],
  };

  const restored = validate(legacy);
  assert.equal(restored.recurring.length, 1);
  assert.equal(restored.recurring[0].paused, false);
  assert.equal(restored.recurring[0].endedAt, null);
  assert.deepEqual(restored.recurring[0].excluded, []);
});
