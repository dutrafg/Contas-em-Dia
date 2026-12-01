import { log } from "../core/logger.js";
const HANDLE = "backup-handle";
const BACKUP_STATE = "contas-em-dia-backup-state-v1";

// Lê somente o estado técnico do último backup confirmado.
export function readBackupState() {
  try {
    return JSON.parse(localStorage.getItem(BACKUP_STATE) || "{}") || {};
  } catch {
    return {};
  }
}

// Salva o estado do backup para que Ajustes mostre a situação após reabrir o app.
function updateBackupState(changes) {
  try {
    localStorage.setItem(
      BACKUP_STATE,
      JSON.stringify({ ...readBackupState(), ...changes }),
    );
  } catch (error) {
    log("backup", "state_save_failed", "error", {
      errorName: error.name || "Error",
    });
  }
}
// Abre o IndexedDB usado para lembrar o arquivo de backup escolhido.
function db() {
  return new Promise((resolve, reject) => {
    let req = indexedDB.open("contas-em-dia-handles", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("settings");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      log("backup", "database_open_failed", "error", {
        errorName: req.error?.name || "Error",
      });
      reject(req.error);
    };
  });
}
// Guarda a referência ao arquivo autorizado pelo usuário.
export async function handleSet(handle) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction("settings", "readwrite");
    t.objectStore("settings").put(handle, HANDLE);
    t.oncomplete = () => {
      d.close();
      log("backup", "linked");
      resolve();
    };
    t.onerror = () => {
      d.close();
      log("backup", "link_save_failed", "error", {
        errorName: t.error?.name || "Error",
      });
      reject(t.error);
    };
  });
}
// Recupera a referência ao arquivo vinculada anteriormente.
export async function handleGet() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction("settings");
    let q = t.objectStore("settings").get(HANDLE);
    q.onsuccess = () => {
      const result = q.result;
      d.close();
      resolve(result);
    };
    q.onerror = () => {
      d.close();
      log("backup", "handle_load_failed", "error", {
        errorName: q.error?.name || "Error",
      });
      reject(q.error);
    };
  });
}

// Renova a autorização do arquivo salvo depois de uma confirmação explícita.
export async function authorizeHandle(
  handle,
  { recordState = true, recordEvent = true } = {},
) {
  if (!handle || typeof handle.requestPermission !== "function") return false;
  const permission = await handle.requestPermission({ mode: "readwrite" });
  const granted = permission === "granted";
  if (recordState)
    updateBackupState({
      linked: true,
      permissionExpired: !granted,
      ...(granted ? { lastError: null } : {}),
    });
  if (recordEvent)
    log(
      "backup",
      granted ? "permission_renewed" : "permission_not_renewed",
      granted ? "info" : "warning",
    );
  return granted;
}
// Serializa gravações para evitar que alterações sucessivas sobrescrevam um backup mais recente.
export function createWriter(onStatus) {
  let handle = null,
    queue = Promise.resolve();
  return {
    set(h) {
      handle = h;
    },
    write(data) {
      if (!handle) return Promise.resolve(false);
      const snapshot = JSON.stringify(data, null, 2);
      queue = queue
        .then(async () => {
          if (
            (await handle.queryPermission({ mode: "readwrite" })) !== "granted"
          ) {
            updateBackupState({ linked: true, permissionExpired: true });
            onStatus("Permissão do arquivo expirada");
            log("backup", "permission_expired", "warning");
            return false;
          }
          let w = await handle.createWritable();
          await w.write(snapshot);
          await w.close();
          const verified = typeof handle.getFile === "function";
          if (verified) {
            const saved = await (await handle.getFile()).text();
            if (saved !== snapshot)
              throw Error("A conferência da cópia não corresponde ao arquivo");
          }
          updateBackupState({
            linked: true,
            permissionExpired: false,
            lastSuccessfulWriteAt: new Date().toISOString(),
            lastError: null,
          });
          onStatus(
            "Arquivo atualizado " + new Date().toLocaleTimeString("pt-BR"),
          );
          log("backup", "automatic_write", "info", { verified });
          return true;
        })
        .catch((e) => {
          updateBackupState({
            linked: true,
            permissionExpired: false,
            lastError: e.name || "Error",
          });
          onStatus("Falha ao gravar: " + e.message);
          log("backup", "write_failed", "error", { errorName: e.name });
          return false;
        });
      return queue;
    },
  };
}
