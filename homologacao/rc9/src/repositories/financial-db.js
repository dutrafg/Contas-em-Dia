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
// Compara valores JSON normalizados, sem serializar cada registro duas vezes.
function sameJsonValue(a, b, depth = 0) {
  if (a === b) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  if (depth > 40) return JSON.stringify(a) === JSON.stringify(b);
  const keys = Object.keys(a),
    otherKeys = Object.keys(b);
  if (keys.length !== otherKeys.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key !== otherKeys[i] && !Object.hasOwn(b, key)) return false;
    const left = a[key],
      right = b[key];
    if (
      left !== right &&
      (left === null ||
        right === null ||
        typeof left !== "object" ||
        typeof right !== "object" ||
        !sameJsonValue(left, right, depth + 1))
    )
      return false;
  }
  return true;
}
function recordDelta(before, after) {
  const put = [],
    remove = [],
    undoPut = [],
    undoRemove = [];
  // Edições comuns mantêm a ordem dos IDs. Evita construir um Map para toda a base.
  if (sameRecordOrder(before, after)) {
    for (let i = 0; i < after.length; i++)
      if (!sameJsonValue(before[i], after[i])) {
        put.push(after[i]);
        undoPut.push(before[i]);
      }
    return { put, remove, undoPut, undoRemove };
  }
  const old = new Map(before.map((x) => [x.id, x]));
  for (const record of after) {
    const id = record.id,
      prior = old.get(id);
    if (!prior || !sameJsonValue(prior, record)) {
      put.push(record);
      if (prior) undoPut.push(prior);
      else undoRemove.push(id);
    }
    old.delete(id);
  }
  for (const [id, record] of old) {
    remove.push(id);
    undoPut.push(record);
  }
  return { put, remove, undoPut, undoRemove };
}
function recordOrder(records) {
  return records.map((x) => x.id);
}
function orderRecords(records, order) {
  const map = new Map(records.map((x) => [x.id, x]));
  if (
    !Array.isArray(order) ||
    order.length !== map.size ||
    new Set(order).size !== order.length ||
    order.some((id) => !map.has(id))
  )
    throw Error("Índice de registros inconsistente");
  return order.map((id) => map.get(id));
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
function reverseRecords(records, delta, order) {
  const map = new Map(records.map((x) => [x.id, x]));
  for (const id of delta.undoRemove) map.delete(id);
  for (const x of delta.undoPut) map.set(x.id, x);
  return orderRecords([...map.values()], order);
}
function financialChanges(before, after) {
  return {
    items: recordDelta(before.items, after.items),
    recurring: recordDelta(before.recurring, after.recurring),
  };
}
function sameRecordOrder(a, b) {
  return a.length === b.length && a.every((x, i) => x.id === b[i].id);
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
  if (entry.format !== "ced-undo-v2") return validate(entry);
  if (current.revision !== entry.nextRevision)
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
    ];
    let ready = 0;
    const run = () => {
      if (++ready !== reqs.length) return;
      try {
        const [head, legacy, rows, series] = reqs.map((q) => q.result);
        if (!head && legacy === undefined && (rows.length || series.length))
          throw Error("Metadados ausentes; registros preservados");
        const current =
          head !== undefined ? decodeFinancial(head, rows, series) : legacy;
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
  return financialTransaction((x) => x, connection, "readonly");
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
