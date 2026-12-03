const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const { exportData, fillBackup } = require("./flows.cjs");

// Lê o estado persistido por transação independente, inclusive o histórico reversível.
async function persisted(page) {
  return page.evaluate(async () => {
    const request = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await request(indexedDB.open("contas-em-dia-finance-v1"));
    try {
      const tx = db.transaction(["state", "items", "recurring", "history"]);
      return await Promise.all(
        ["state", "items", "recurring", "history"].map((name) =>
          request(tx.objectStore(name).getAll()),
        ),
      );
    } finally {
      db.close();
    }
  });
}

// Usa um único backup sintético para atingir a fronteira de escrita pela interface.
async function attemptImport(page, before, suffix, expectedMessage) {
  const incoming = structuredClone(before);
  incoming.items.push({
    id: "ced-qa-" + suffix,
    title: "Registro sintético de persistência",
    type: "entrada",
    status: "realizado",
    date: "2026-12-03",
    category: "Outros",
    cents: 99001,
  });
  page.once("dialog", (dialog) => dialog.accept());
  await fillBackup(page, incoming);
  await page.locator("#toast").filter({ hasText: expectedMessage }).waitFor();
  const message = await page.locator("#toast").innerText();
  assert.doesNotMatch(message, /Backup restaurado|dados salvos/i);
  return message;
}

// A injeção atinge somente a origem descartável e mantém transações reais do navegador.
async function injectedFailures({ page, check }) {
  for (const [mode, error, notice] of [
    ["quota", "QuotaExceededError", /espaço disponível/i],
    ["abort", "AbortError", /interrompida/i],
    [
      "unavailable",
      "InvalidStateError",
      /armazenamento financeiro está indisponível/i,
    ],
  ]) {
    await check(
      "Injeção de falha de persistência: " + mode,
      "Estado, revisão, histórico e exportação manual preservados após recarregar.",
      async () => {
        const before = await exportData(page);
        const raw = await persisted(page);
        await page.evaluate((mode) => {
          const originalTransaction = IDBDatabase.prototype.transaction;
          const originalPut = IDBObjectStore.prototype.put;
          let armed = true;
          IDBDatabase.prototype.transaction = function (
            stores,
            access,
            ...rest
          ) {
            if (
              armed &&
              mode === "unavailable" &&
              this.name === "contas-em-dia-finance-v1" &&
              access === "readwrite"
            ) {
              armed = false;
              throw new DOMException(
                "Falha sintética de disponibilidade",
                "InvalidStateError",
              );
            }
            return originalTransaction.call(this, stores, access, ...rest);
          };
          IDBObjectStore.prototype.put = function (...args) {
            if (
              armed &&
              this.name === "items" &&
              this.transaction.db.name === "contas-em-dia-finance-v1"
            ) {
              armed = false;
              if (mode === "abort") {
                // O histórico já foi enfileirado. Aborta durante a gravação do item.
                const put = originalPut.apply(this, args);
                put.addEventListener("success", () => put.transaction.abort(), {
                  once: true,
                });
                return put;
              }
              throw new DOMException(
                "Falha sintética de quota",
                "QuotaExceededError",
              );
            }
            return originalPut.apply(this, args);
          };
        }, mode);
        const message = await attemptImport(
          page,
          before,
          "fault-" + mode,
          notice,
        );
        assert.deepEqual(await exportData(page), before);
        assert.deepEqual(await persisted(page), raw);
        const events = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("contas-em-dia-logs-v2") || "[]"),
        );
        const last = events.filter((e) => e.action === "command_failed").at(-1);
        assert.equal(last?.details.errorName, error);
        await page.reload();
        await page.locator(".brand").waitFor();
        assert.deepEqual(await exportData(page), before);
        assert.deepEqual(await persisted(page), raw);
        return {
          faultInjected: true,
          error,
          message,
          revision: before.revision,
          records: before.items.length,
          history: raw[3].length,
        };
      },
    );
  }
}

// A prova de controle usa o IndexedDB nativo. Nenhum método de escrita é substituído.
async function nativeQuota({ page, context, url, evidence }) {
  const result = {
    name: "Quota de armazenamento nativa do IndexedDB",
    expected:
      "Controle retorna QuotaExceededError. Importação falha e estado permanece idêntico após reload.",
  };
  evidence.checks.push(result);
  const before = await exportData(page);
  const raw = await persisted(page);
  const client = await context.newCDPSession(page);
  const origin = new URL(url).origin;
  try {
    await client.send("Storage.overrideQuotaForOrigin", {
      origin,
      quotaSize: 1,
    });
    // Chromium reduz gradualmente seu orçamento de quota em cache por 30 s.
    await sleep(31000);
    const control = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("ced-quota-controle", 1);
          req.onupgradeneeded = () => req.result.createObjectStore("fixtures");
          req.onerror = () => resolve(req.error.name);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("fixtures", "readwrite");
            tx.oncomplete = () => {
              db.close();
              resolve("gravou");
            };
            tx.onabort = () => {
              db.close();
              resolve(tx.error?.name ?? "AbortError");
            };
            try {
              tx.objectStore("fixtures").put(
                new Uint8Array(256 * 1024),
                "teste",
              );
            } catch (error) {
              db.close();
              reject(error);
            }
          };
        }),
    );
    const metrics = await client.send("Storage.getUsageAndQuota", { origin });
    result.observed = {
      control,
      reportedQuota: metrics.quota,
      overrideActive: metrics.overrideActive,
    };
    if (control !== "QuotaExceededError") {
      result.status = "bloqueado";
      result.reason = "O controle nativo não confirmou a rejeição por quota.";
      return;
    }
    result.observed.message = await attemptImport(
      page,
      before,
      "native-quota",
      /espaço disponível/i,
    );
    assert.deepEqual(await exportData(page), before);
    assert.deepEqual(await persisted(page), raw);
    await page.reload();
    await page.locator(".brand").waitFor();
    assert.deepEqual(await exportData(page), before);
    assert.deepEqual(await persisted(page), raw);
    result.observed.revision = before.revision;
    result.observed.history = raw[3].length;
    result.status = "aprovado";
  } catch (error) {
    result.status = "falhou";
    result.reason = error.message;
    process.exitCode = 1;
  } finally {
    await client
      .send("Storage.overrideQuotaForOrigin", { origin })
      .catch(() => {});
    await client.detach();
  }
}
module.exports = { injectedFailures, nativeQuota };
