// Operações puras de histórico: sem DOM, relógio ou armazenamento.
// Compara valores JSON normalizados, sem serializar cada registro duas vezes.
export function sameJsonValue(a, b, depth = 0) {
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
export function recordDelta(before, after) {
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
export function recordOrder(records) {
  return records.map((x) => x.id);
}
export function orderRecords(records, order) {
  const map = new Map(records.map((x) => [x.id, x]));
  if (
    !Array.isArray(order) ||
    records.length !== map.size ||
    order.length !== map.size ||
    new Set(order).size !== order.length ||
    order.some((id) => !map.has(id))
  )
    throw Error("Índice de registros inconsistente");
  return order.map((id) => map.get(id));
}
export function reverseRecords(records, delta, order) {
  // Deltas são dados persistidos, não comandos confiáveis. Nunca ocultar
  // registros repetidos ou removidos indevidamente pela semântica de Map.
  if (!historyObject(delta) || !Array.isArray(delta.undoRemove) || !Array.isArray(delta.undoPut))
    throw Error("Delta de histórico inválido");
  const map = new Map(records.map((x) => [x.id, x]));
  if (map.size !== records.length) throw Error("Registros de histórico duplicados");
  const removed = new Set(), restored = new Set();
  for (const id of delta.undoRemove) {
    if (typeof id !== "string" || removed.has(id) || !map.has(id))
      throw Error("Remoção de histórico inconsistente");
    removed.add(id);
    map.delete(id);
  }
  for (const x of delta.undoPut) {
    if (!historyObject(x) || typeof x.id !== "string" || restored.has(x.id) || removed.has(x.id))
      throw Error("Restauração de histórico inconsistente");
    restored.add(x.id);
    map.set(x.id, x);
  }
  return orderRecords([...map.values()], order);
}
export function sameRecordOrder(a, b) {
  return a.length === b.length && a.every((x, i) => x.id === b[i].id);
}
function historyObject(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
// A retenção remove somente o prefixo antigo; o sufixo restante deve ser contínuo.
export function validHistoryKeys(keys, revision) {
  if (!Number.isSafeInteger(revision) || revision < 0) return false;
  if (!keys.length) return true;
  return keys.every((key, index) => Number.isSafeInteger(key) && key >= 0 && key === revision - keys.length + index);
}
