// Permite recursos PWA apenas em HTTPS ou em endereços locais confiáveis.
export function supportsPwaOrigin(origin = globalThis.location) {
  if (!origin || origin.origin === "null") return false;
  if (origin.protocol === "https:") return true;
  return (
    origin.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(origin.hostname)
  );
}
