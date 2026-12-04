// Backup manual autenticado. A senha não é persistida nem registrada.
var BACKUP_KDF_ITERATIONS = 600000;
function backupCrypto() {
  if (!globalThis.crypto?.subtle)
    throw Error("Backup protegido exige HTTPS ou navegador local compatível.");
  return globalThis.crypto;
}
function bytesToBase64(bytes) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
function base64ToBytes(str, max) {
  if (
    typeof str !== "string" ||
    str.length > Math.ceil(max / 3) * 4 ||
    str.length % 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(str)
  )
    throw Error("Backup protegido inválido");
  // Verifica o tamanho decodificado antes de alocar; o último sexteto deve
  // ter bits de preenchimento zerados (representação Base64 canônica).
  const padding = str.endsWith("==") ? 2 : str.endsWith("=") ? 1 : 0;
  const length = str.length / 4 * 3 - padding;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const last = padding ? alphabet.indexOf(str[str.length - padding - 1]) : 0;
  if (length > max || length < 0 || (padding === 2 && (last & 15)) || (padding === 1 && (last & 3)))
    throw Error("Backup protegido inválido");
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}
async function backupKey(password, salt) {
  const c = backupCrypto();
  const raw = await c.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return c.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: BACKUP_KDF_ITERATIONS,
      hash: "SHA-256",
    },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function encryptBackup(data, password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 1024
  )
    throw Error("Use uma senha de 12 a 1024 caracteres.");
  const c = backupCrypto();
  const salt = c.getRandomValues(new Uint8Array(16)),
    iv = c.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(validate(data)));
  if (encoded.length > 110_000_000)
    throw Error("Backup grande demais para criptografia local.");
  const key = await backupKey(password, salt);
  const bytes = new Uint8Array(
    await c.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode("ced-encrypted-v1"),
      },
      key,
      encoded,
    ),
  );
  return {
    format: "ced-encrypted-v1",
    kdf: "PBKDF2-SHA256",
    iterations: BACKUP_KDF_ITERATIONS,
    cipher: "AES-256-GCM",
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    payload: bytesToBase64(bytes),
  };
}
async function decryptBackup(envelope, password) {
  if (
    !envelope ||
    envelope.format !== "ced-encrypted-v1" ||
    envelope.kdf !== "PBKDF2-SHA256" ||
    envelope.iterations !== BACKUP_KDF_ITERATIONS ||
    envelope.cipher !== "AES-256-GCM" ||
    typeof password !== "string" ||
    password.length > 1024
  )
    throw Error("Formato de backup protegido inválido.");
  const salt = base64ToBytes(envelope.salt, 16),
    iv = base64ToBytes(envelope.iv, 12),
    bytes = base64ToBytes(envelope.payload, 110_000_016);
  if (salt.length !== 16 || iv.length !== 12 || bytes.length < 16)
    throw Error("Backup protegido inválido.");
  const key = await backupKey(password, salt);
  let plain;
  try {
    plain = await backupCrypto().subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode("ced-encrypted-v1"),
      },
      key,
      bytes,
    );
  } catch {
    throw Error("Senha incorreta ou backup alterado.");
  }
  return validate(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)),
  );
}
function backupPassword(confirmPassword) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", "backup-password-title");
    dialog.innerHTML = `<form><h2 id="backup-password-title">Senha do backup</h2><label>Senha<input type="password" name="password" autocomplete="${confirmPassword ? "new-password" : "current-password"}" required maxlength="1024" ${confirmPassword ? 'minlength="12"' : ""}></label>${confirmPassword ? '<label>Confirme a senha<input type="password" name="confirm" autocomplete="new-password" required maxlength="1024" minlength="12"></label><p>Guarde a senha. Não existe recuperação de senha.</p>' : ""}<p role="alert" id="password-error"></p><div class="actions"><button type="submit" class="primary">Continuar</button><button type="button" class="secondary" data-cancel>Cancelar</button></div></form>`;
    document.body.append(dialog);
    let answer = null;
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        resolve(answer);
      },
      { once: true },
    );
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    dialog.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget),
        pass = f.get("password");
      if (confirmPassword && pass !== f.get("confirm")) {
        dialog.querySelector("#password-error").textContent =
          "As senhas não coincidem.";
        return;
      }
      answer = pass;
      dialog.close();
    };
    dialog.showModal();
  });
}
async function auditEncryptedBackup() {
  const out = [];
  const run = async (id, fn) => {
    try {
      if (!(await fn())) throw Error("Resultado divergente");
      out.push(result("backup", id, "ok", "WebCrypto: cenário sintético"));
    } catch (e) {
      out.push(result("backup", id, "fail", e.name || "Error"));
    }
  };
  if (!globalThis.crypto?.subtle)
    return [
      result(
        "backup",
        "Criptografia",
        "info",
        "Não executado: WebCrypto indisponível",
      ),
    ];
  const d = validate(initial()),
    pass = "senha-sintetica-123";
  let envelope;
  await run("AES-GCM exporta e importa", async () => {
    envelope = await encryptBackup(d, pass);
    return (
      JSON.stringify(await decryptBackup(envelope, pass)) === JSON.stringify(d)
    );
  });
  if (!envelope) return out;
  await run("AES-GCM recusa senha incorreta", async () => {
    try {
      await decryptBackup(envelope, "senha-incorreta");
      return false;
    } catch {
      return true;
    }
  });
  await run("AES-GCM detecta alteração", async () => {
    const b = base64ToBytes(envelope.payload, 110_000_016);
    b[0] ^= 1;
    try {
      await decryptBackup({ ...envelope, payload: bytesToBase64(b) }, pass);
      return false;
    } catch {
      return true;
    }
  });
  await run("AES-GCM sal e nonce novos", async () => {
    const another = await encryptBackup(d, pass);
    return (
      another.salt !== envelope.salt &&
      another.iv !== envelope.iv &&
      another.payload !== envelope.payload
    );
  });
  await run("AES-GCM recusa KDF adulterada", async () => {
    try {
      await decryptBackup({ ...envelope, iterations: 1 }, pass);
      return false;
    } catch {
      return true;
    }
  });
  await run("AES-GCM recusa senha curta", async () => {
    try {
      await encryptBackup(d, "curta");
      return false;
    } catch {
      return true;
    }
  });
  return out;
}

// Envelope opcional de integridade; não autentica autoria e não cifra o conteúdo.
async function checksumPayload(encoded) {
  const c = backupCrypto();
  const bytes = new Uint8Array(
    await c.subtle.digest("SHA-256", encoded),
  );
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function verifiedBackup(data2) {
  const normalized = validate(data2),
    payload = JSON.stringify(normalized),
    encoded = new TextEncoder().encode(payload);
  if (encoded.length > 75_000_000)
    throw Error(
      "Base grande demais para o envelope verificado. Use o JSON compatível.",
    );
  return {
    format: "ced-verified-v1",
    schemaVersion: normalized.version,
    revision: normalized.revision,
    createdAt: new Date().toISOString(),
    algorithm: "SHA-256",
    checksum: await checksumPayload(encoded),
    payload,
  };
}
async function readVerifiedBackup(envelope) {
  if (
    !envelope ||
    envelope.format !== "ced-verified-v1" ||
    envelope.algorithm !== "SHA-256" ||
    envelope.schemaVersion !== 1 ||
    !Number.isSafeInteger(envelope.revision) ||
    typeof envelope.payload !== "string" ||
    envelope.payload.length > 75_000_000 ||
    typeof envelope.checksum !== "string" ||
    !/^([a-f0-9]{64})$/.test(envelope.checksum)
  )
    throw Error("Envelope de backup inválido");
  const encoded = new TextEncoder().encode(envelope.payload);
  if (encoded.length > 75_000_000) throw Error("Envelope de backup inválido");
  if ((await checksumPayload(encoded)) !== envelope.checksum)
    throw Error("Integridade do backup divergente. Nenhum dado foi alterado.");
  const incoming = validate(JSON.parse(envelope.payload));
  if (incoming.revision !== envelope.revision)
    throw Error("Revisão do envelope divergente");
  return incoming;
}

var value = (item) => item.cents / 100;
var realized = (data) =>
  data.items.filter((item) => item.status === "realizado");

