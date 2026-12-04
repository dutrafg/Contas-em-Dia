// Banco v2: registros individuais, revisão atômica e histórico reversível.
var financialDB = null;
var storageMode = "unavailable";
var FINANCIAL_DB_VERSION = 2;
function splitFinancial(data2) {
  const { items, recurring, ...meta } = data2;
  return { meta, items, recurring };
}
function joinFinancial(parts) {
  return { ...parts.meta, items: parts.items, recurring: parts.recurring };
}
function orderedMeta(parts) {
  return {
    ...parts.meta,
    _itemOrder: recordOrder(parts.items),
    _seriesOrder: recordOrder(parts.recurring),
  };
}
function decodeFinancial(meta, items, recurring) {
  const { _itemOrder, _seriesOrder, ...rest } = meta;
  return joinFinancial({
    meta: rest,
    items: orderRecords(items, _itemOrder),
    recurring: orderRecords(recurring, _seriesOrder),
  });
}
function financialChanges(before, after) {
  return {
    items: recordDelta(before.items, after.items),
    recurring: recordDelta(before.recurring, after.recurring),
  };
}
function makeFinancialUndo(
  before,
  after,
  changes = financialChanges(before, after),
) {
  const a = splitFinancial(before),
    meta = { ...a.meta },
    { items, recurring } = changes;
  if (!sameRecordOrder(before.items, after.items))
    meta._itemOrder = recordOrder(before.items);
  if (!sameRecordOrder(before.recurring, after.recurring))
    meta._seriesOrder = recordOrder(before.recurring);
  return {
    revision: before.revision,
    format: "ced-undo-v2",
    nextRevision: after.revision,
    meta,
    items: { undoPut: items.undoPut, undoRemove: items.undoRemove },
    recurring: { undoPut: recurring.undoPut, undoRemove: recurring.undoRemove },
  };
}
function undoFinancial(current, entry) {
  if (!isObject(current) || !isObject(entry) ||
      !Number.isSafeInteger(current.revision) || current.revision < 1 ||
      !Number.isSafeInteger(entry.revision) || entry.revision !== current.revision - 1)
    throw Error("Histórico de revisões interrompido");
  if (entry.format === undefined) return validate(entry);
  if (entry.format !== "ced-undo-v2" || current.revision !== entry.nextRevision ||
      !isObject(entry.meta) || entry.meta.revision !== entry.revision)
    throw Error("Histórico de revisões interrompido");
  const { _itemOrder, _seriesOrder, ...meta } = entry.meta;
  return validate({
    ...meta,
    items: reverseRecords(
      current.items,
      entry.items,
      _itemOrder ?? recordOrder(current.items),
    ),
    recurring: reverseRecords(
      current.recurring,
      entry.recurring,
      _seriesOrder ?? recordOrder(current.recurring),
    ),
  });
}
function openFinancialDB(
  name = "contas-em-dia-finance-v1",
  version = FINANCIAL_DB_VERSION,
) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    let abandoned = false;
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("state")) d.createObjectStore("state");
      if (!d.objectStoreNames.contains("history"))
        d.createObjectStore("history", { keyPath: "revision" });
      if (version >= 2) {
        if (!d.objectStoreNames.contains("items"))
          d.createObjectStore("items", { keyPath: "id" });
        if (!d.objectStoreNames.contains("recurring"))
          d.createObjectStore("recurring", { keyPath: "id" });
      }
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      abandoned = true;
      reject(
        Error("Feche outras abas do Contas em Dia para atualizar o banco."),
      );
    };
    req.onsuccess = () => {
      const db = req.result;
      if (abandoned) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
// Todas as leituras e gravações pertencem à mesma transação. A função action é síncrona.
function financialTransaction(
  action,
  connection = financialDB,
  mode = "readwrite",
) {
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(
      ["state", "history", "items", "recurring"],
      mode,
    );
    const state = tx.objectStore("state"),
      history = tx.objectStore("history"),
      items = tx.objectStore("items"),
      recurring = tx.objectStore("recurring");
    let output, failure;
    tx.oncomplete = () => resolve(output);
    tx.onabort = () =>
      reject(
        failure ||
          tx.error ||
          new DOMException("Transação cancelada", "AbortError"),
      );
    tx.onerror = () => {};
    const reqs = [
      state.get("head"),
      state.get("current"),
      items.getAll(),
      recurring.getAll(),
      state.get("legacy-v1"),
      history.getAllKeys(),
    ];
    let ready = 0;
    const run = () => {
      if (++ready !== reqs.length) return;
      try {
        const [head, legacy, rows, series, preservedLegacy, historyKeys] = reqs.map((q) => q.result);
        // Sem metadados atuais, cópias remanescentes são evidência de uma base
        // incompleta; nunca iniciar por cima delas nem substituir o original v1.
        if (head === undefined && (preservedLegacy !== undefined ||
            (legacy === undefined && historyKeys.length)))
          throw Error("Banco incompleto: histórico ou cópia de migração preservados");
        // Uma migração v1 válida não contém simultaneamente tabelas v2.
        // Em caso de ambiguidade, não escolher nem sobrescrever uma das cópias.
        if (head !== undefined && legacy !== undefined)
          throw Error("Metadados conflitantes; registros preservados");
        if (head === undefined && (rows.length || series.length))
          throw Error("Metadados ausentes; registros preservados");
        if (head !== undefined && (!isObject(head) || !Number.isSafeInteger(head.revision) || head.revision < 0))
          throw Error("Metadados inválidos; registros preservados");
        const current =
          head !== undefined ? decodeFinancial(head, rows, series) : legacy;
        // Chaves de histórico conflitantes não podem ser substituídas por
        // history.put nem descartadas pela retenção de revisões.
        if (historyKeys.length && current !== undefined &&
            !validHistoryKeys(historyKeys, current?.revision))
          throw Error("Histórico de revisões incompatível; registros preservados");
        const facade = {
          put(candidate, key, changes) {
            if (key !== "current") throw Error("Chave financeira inválida");
            const parts = splitFinancial(candidate);
            const a =
                head !== undefined && changes
                  ? changes.items
                  : recordDelta(head !== undefined ? rows : [], parts.items),
              b =
                head !== undefined && changes
                  ? changes.recurring
                  : recordDelta(
                      head !== undefined ? series : [],
                      parts.recurring,
                    );
            for (const id of a.remove) items.delete(id);
            for (const x of a.put) items.put(x);
            for (const id of b.remove) recurring.delete(id);
            for (const x of b.put) recurring.put(x);
            if (legacy !== undefined) {
              state.put(legacy, "legacy-v1");
              state.delete("current");
            }
            state.put(orderedMeta(parts), "head");
          },
        };
        output = action(current, facade, history, tx, {
          legacy: head === undefined && legacy !== undefined,
        });
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
    for (const req of reqs) req.onsuccess = run;
  });
}
// Um único snapshot somente leitura, inclusive quando o índice principal é inválido.
function readRecoverySnapshot(connection) {
  return new Promise((resolve, reject) => {
    const tables = ["state", "history", "items", "recurring"];
    const tx = connection.transaction(tables, "readonly");
    const requests = tables.map((name) => {
      const store = tx.objectStore(name);
      return [store.getAllKeys(), store.getAll()];
    });
    tx.onabort = () => reject(tx.error || new DOMException("Leitura interrompida", "AbortError"));
    tx.oncomplete = () => resolve(Object.fromEntries(tables.map((name, index) => {
      const [keys, values] = requests[index].map((request) => request.result);
      return [name, keys.map((key, i) => ({ key, value: values[i] }))];
    })));
  });
}

async function initializeFinancialStorage() {
  if (!supportsPwaOrigin() && location.protocol === "file:") {
    storageMode = "legacy-file";
    return read();
  }
  financialDB = await openFinancialDB();
  const current = await financialTransaction(
    (stored, state, _history, _tx, info) => {
      if (stored !== undefined) {
        const normalized = validate(stored);
        if (info.legacy) state.put(normalized, "current");
        return normalized;
      }
      const migrated = read();
      if (getLoadIssue()) return migrated;
      const normalized = validate(migrated);
      state.put(normalized, "current");
      return normalized;
    },
  );
  storageMode = "indexeddb";
  return current;
}
async function saveFinancial(candidate, { restore = false } = {}) {
  if (storageMode === "legacy-file") {
    if (restore) return recover(candidate);
    persist(candidate);
    return candidate;
  }
  if (storageMode !== "indexeddb")
    throw Error(
      "Banco financeiro indisponível. Nenhuma alteração foi gravada.",
    );
  if (loadIssue && !restore) throw Error("Recupere os dados antes de salvar.");
  const saved = await commitIndexedDB(candidate, { restore });
  if (restore) loadIssue = null;
  return saved;
}
async function commitIndexedDB(
  candidate,
  { restore = false } = {},
  connection = financialDB,
) {
  const normalized = validate(candidate);
  return financialTransaction((stored, state, history) => {
    // A revisão sozinha não comprova que o banco é íntegro. Inclusive na
    // restauração, preservar o estado inválido para recuperação explícita.
    if (stored !== undefined) {
      try { validate(stored); }
      catch { throw Error("Banco financeiro inválido; registros preservados. Exporte a cópia de segurança antes de recuperar."); }
    }
    const revision = stored?.revision ?? 0;
    if (revision !== normalized.revision)
      throw Error(
        restore
          ? "Os dados mudaram durante a restauração. Recarregue e confirme novamente."
          : "Conflito: outra aba alterou os dados. Recarregue antes de salvar.",
      );
    if (!Number.isSafeInteger(revision + 1))
      throw Error("Revisão fora do intervalo seguro");
    normalized.revision = revision + 1;
    normalized.updatedAt = new Date().toISOString();
    const changes = stored ? financialChanges(stored, normalized) : null;
    const undo = stored ? makeFinancialUndo(stored, normalized, changes) : null;
    if (undo) history.put(undo);
    state.put(normalized, "current", changes);
    const retention = undo
      ? Math.max(
          1,
          Math.min(
            5,
            Math.floor(40_000_000 / Math.max(1, JSON.stringify(undo).length)),
          ),
        )
      : 5;
    const keys = history.getAllKeys();
    keys.onsuccess = () => {
      for (const key of keys.result.slice(0, -retention)) history.delete(key);
    };
    return normalized;
  }, connection);
}
function readFinancialCurrent(connection = financialDB) {
  return financialTransaction((x) => x === undefined ? undefined : validate(x), connection, "readonly");
}
async function previousSnapshots() {
  if (storageMode === "legacy-file") {
    const raw = localStorage.getItem(KEY + "-pre-restore");
    return raw ? [validate(JSON.parse(raw))] : [];
  }
  if (storageMode !== "indexeddb") return [];
  let current, entries;
  await financialTransaction(
    (stored, _state, history) => {
      current = stored;
      const req = history.getAll();
      req.onsuccess = () => {
        entries = req.result.reverse();
      };
    },
    financialDB,
    "readonly",
  );
  return reconstructHistory(current, entries);
}
function reconstructHistory(current, entries) {
  const out = [];
  for (const entry of entries) {
    current = undoFinancial(current, entry);
    out.push(current);
  }
  return out;
}

async function auditFinancialDB() {
  const results = [];
  const name = "ced-test-" + newId(),
    migrationName = name + "-migration";
  let a, b, legacy, upgraded;
  const run = async (id, fn) => {
    try {
      await fn();
      results.push(
        result("armazenamento", id, "ok", "IndexedDB real em banco sintético"),
      );
    } catch (e) {
      results.push(result("armazenamento", id, "fail", e.name || "Error"));
    }
  };
  const expect = (ok) => {
    if (!ok) throw Error("Resultado divergente");
  };
  try {
    a = await openFinancialDB(name);
    b = await openFinancialDB(name);
    const d = validate(initial());
    await run("IDB inicialização sintética", async () => {
      await financialTransaction((_, s) => s.put(d, "current"), a);
      expect((await financialTransaction((x) => x, a)).revision === 0);
    });
    await run("IDB escrita concorrente", async () => {
      const x = structuredClone(d),
        y = structuredClone(d);
      x.items.push({
        id: "x",
        title: "Teste",
        category: "Outros",
        type: "entrada",
        cents: 100,
        date: "2026-01-01",
        status: "realizado",
      });
      y.items.push({ ...x.items[0], id: "y" });
      const settled = await Promise.allSettled([
        commitIndexedDB(x, {}, a),
        commitIndexedDB(y, {}, b),
      ]);
      expect(settled.filter((v) => v.status === "fulfilled").length === 1);
      const state = await financialTransaction((x) => x, a);
      expect(state.items.length === 1 && state.revision === 1);
    });
    await run("IDB abort preserva estado", async () => {
      try {
        await financialTransaction((x, s) => {
          s.put({ ...x, revision: 999 }, "current");
          throw Error("abortar");
        }, a);
      } catch {}
      expect((await financialTransaction((x) => x, a)).revision === 1);
    });
    await run("IDB restauração atômica", async () => {
      const current = await financialTransaction((x) => x, a);
      const restored = { ...d, revision: current.revision };
      await commitIndexedDB(restored, { restore: true }, a);
      const state = await financialTransaction((x) => x, a);
      expect(state.items.length === 0 && state.revision === 2);
    });
    await run("IDB retenção de histórico", async () => {
      for (let i = 0; i < 7; i++) {
        let x = await financialTransaction((x) => x, a);
        await commitIndexedDB(x, {}, a);
      }
      const count = await new Promise((resolve, reject) => {
        const q = a.transaction("history").objectStore("history").count();
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(count === 5);
    });
    await run("IDB registros e metadados separados", async () => {
      const raw = await new Promise((resolve, reject) => {
        const q = a.transaction("state").objectStore("state").get("head");
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(
        raw && !Object.hasOwn(raw, "items") && Array.isArray(raw._itemOrder),
      );
    });
    await run("IDB histórico incremental reconstruído", async () => {
      let cur, entries;
      await financialTransaction(
        (x, _s, h) => {
          cur = x;
          const q = h.getAll();
          q.onsuccess = () => {
            entries = q.result.reverse();
          };
        },
        a,
        "readonly",
      );
      const h = reconstructHistory(cur, entries);
      expect(
        h.length === 5 &&
          h[0].revision === cur.revision - 1 &&
          h[4].revision === cur.revision - 5,
      );
    });
    await run("IDB migração v1 para v2 preserva original", async () => {
      legacy = await openFinancialDB(migrationName, 1);
      const old = validate({
        ...initial(),
        items: [
          {
            id: "b",
            title: "B",
            category: "Outros",
            type: "entrada",
            cents: 101,
            date: "2026-01-01",
            status: "realizado",
          },
          {
            id: "a",
            title: "A",
            category: "Outros",
            type: "saida",
            cents: 1,
            date: "2026-01-02",
            status: "realizado",
          },
        ],
      });
      await new Promise((resolve, reject) => {
        const tx = legacy.transaction("state", "readwrite");
        tx.objectStore("state").put(old, "current");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      legacy.close();
      legacy = null;
      upgraded = await openFinancialDB(migrationName);
      await financialTransaction((x, s, _h, _t, i) => {
        expect(i.legacy);
        s.put(validate(x), "current");
      }, upgraded);
      const migrated = await readFinancialCurrent(upgraded);
      expect(
        migrated.items.map((x) => x.id).join(",") === "b,a" &&
          balanceCents(migrated) === 100,
      );
      const preserved = await new Promise((resolve, reject) => {
        const q = upgraded
          .transaction("state")
          .objectStore("state")
          .get("legacy-v1");
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(JSON.stringify(preserved) === JSON.stringify(old));
      upgraded.close();
      upgraded = await openFinancialDB(migrationName);
      expect((await readFinancialCurrent(upgraded)).items.length === 2);
    });
  } catch (e) {
    results.push(
      result(
        "armazenamento",
        "IDB testes transacionais",
        "fail",
        e.name || "Error",
      ),
    );
  } finally {
    a?.close();
    b?.close();
    legacy?.close();
    upgraded?.close();
    try {
      indexedDB.deleteDatabase(name);
      indexedDB.deleteDatabase(migrationName);
    } catch {}
  }
  return results;
}

function commitDraft(current, mutate, persistCandidate) {
  const draft = JSON.parse(JSON.stringify(current));
  mutate(draft);
  return persistCandidate(draft) === true;
}

async function commitDraftAsync(current, mutate, persistCandidate) {
  const draft = structuredClone(current);
  mutate(draft);
  return (await persistCandidate(draft)) === true;
}

