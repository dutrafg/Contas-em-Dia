import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeHandle,
  createWriter,
  readBackupState,
} from "../src/modules/backup.js";
import { records } from "../src/core/logger.js";

// Simula um arquivo local para conferir que o backup só confirma gravação validada.
test("backup automático confere o arquivo depois de gravar", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  let contents = "";
  const states = [];
  const writer = createWriter((state) => states.push(state));
  writer.set({
    queryPermission: async () => "granted",
    createWritable: async () => ({
      write: async (text) => {
        contents = text;
      },
      close: async () => {},
    }),
    getFile: async () => ({ text: async () => contents }),
  });
  assert.equal(await writer.write({ test: true }), true);
  assert.deepEqual(JSON.parse(contents), { test: true });
  assert.match(states.at(-1), /^Arquivo atualizado/);
  assert.equal(records().at(-1).details.verified, true);
  assert.equal(readBackupState().permissionExpired, false);
  assert.ok(readBackupState().lastSuccessfulWriteAt);
});

test("backup não informa sucesso quando a permissão expirou", async () => {
  let writes = 0;
  let state = "";
  const writer = createWriter((next) => (state = next));
  writer.set({
    queryPermission: async () => "prompt",
    createWritable: async () => {
      writes += 1;
      throw Error("não deveria gravar");
    },
  });
  assert.equal(await writer.write({}), false);
  assert.equal(writes, 0);
  assert.equal(state, "Permissão do arquivo expirada");
  assert.equal(readBackupState().permissionExpired, true);
});

// Só atualiza o estado do backup quando a pessoa concede a permissão novamente.
test("backup pede autorização novamente para um arquivo já vinculado", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const handle = {
    requestPermission: async ({ mode }) => {
      assert.equal(mode, "readwrite");
      return "granted";
    },
  };

  assert.equal(await authorizeHandle(handle), true);
  assert.equal(readBackupState().permissionExpired, false);
  assert.equal(await authorizeHandle({}), false);
});
