// Gera identificadores mesmo em navegadores que não oferecem randomUUID.
export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const random = Math.random().toString(36).slice(2);
  return `local-${Date.now().toString(36)}-${random}`;
}
