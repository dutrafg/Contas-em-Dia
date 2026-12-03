const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("./load.cjs");

const html =
  process.env.CED_BACKUP_BASELINE ||
  path.join(__dirname, "../dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html");

test("Troca de vínculo descarta uma gravação iniciada no arquivo anterior", async () => {
  const writer = load(html).createWriter(() => {});
  const calls = [];
  let start, release;
  const started = new Promise((resolve) => {
    start = resolve;
  });
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  writer.set({
    queryPermission: async () => "granted",
    createWritable: async () => {
      start();
      await hold;
      return {
        write: async () => calls.push("antigo:escrever"),
        close: async () => calls.push("antigo:commit"),
        abort: async () => calls.push("antigo:abortar"),
      };
    },
    getFile: async () => ({
      text: async () => JSON.stringify({ revision: 1 }, null, 2),
    }),
  });
  const old = writer.write({ revision: 1 });
  await started;
  let contents;
  writer.set({
    queryPermission: async () => "granted",
    createWritable: async () => ({
      write: async (value) => {
        contents = value;
      },
      close: async () => calls.push("novo:commit"),
    }),
    getFile: async () => ({ text: async () => contents }),
  });
  const pending = writer.write({ revision: 2 });
  release();
  assert.equal(await old, false);
  assert.equal(await pending, true);
  assert.deepEqual(calls, ["antigo:abortar", "novo:commit"]);
  assert.equal(JSON.parse(contents).revision, 2);
});
