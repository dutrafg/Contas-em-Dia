const assert = require("node:assert/strict");
const { exportData, fillBackup } = require("./flows.cjs");

// O seletor é substituído somente no teste. A escrita e a releitura usam um handle OPFS real.
async function browserFileBackup({ page, check, waitUntil, addEntry }) {
  await check(
    "Backup automático com arquivo OPFS real",
    "Confirma leitura do arquivo, recarrega vínculo, observa a recriação do arquivo e preserva backup manual quando ele está bloqueado.",
    async () => {
      const file = "qa-backup-sintetico.json";
      const initial = await exportData(page);
      await page.evaluate((file) => {
        window.showSaveFilePicker = async () => {
          const root = await navigator.storage.getDirectory();
          return root.getFileHandle(file, { create: true });
        };
      }, file);
      await page.locator("#link-file").click();
      await page
        .locator("#toast")
        .filter({ hasText: "Arquivo vinculado e cópia conferida" })
        .waitFor();
      // Lê por outro handle para validar os bytes realmente persistidos.
      const read = () =>
        page.evaluate(async (file) => {
          const root = await navigator.storage.getDirectory();
          const handle = await root.getFileHandle(file);
          return JSON.parse(await (await handle.getFile()).text());
        }, file);
      assert.deepEqual(await read(), initial);
      await page.reload();
      await page.locator(".brand").waitFor();
      await addEntry(
        page,
        "Teste de backup OPFS",
        "entrada",
        "0.01",
        "2026-12-03",
        "realizado",
      );
      await waitUntil(async () => (await read()).revision > initial.revision);
      const after = await exportData(page);
      assert.deepEqual(await read(), after);
      await page.evaluate(
        async (file) =>
          (await navigator.storage.getDirectory()).removeEntry(file),
        file,
      );
      await page.locator("nav [data-tab=resumo]").click();
      await addEntry(
        page,
        "Teste após remoção do arquivo",
        "entrada",
        "0.02",
        "2026-12-03",
        "realizado",
      );
      await waitUntil(async () => {
        try {
          return (await read()).revision > after.revision;
        } catch {
          return false;
        }
      });
      const recreated = await exportData(page);
      assert.deepEqual(await read(), recreated);
      await page.evaluate(async (file) => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle(file);
        window.qaExclusiveWriter = await handle.createWritable({
          mode: "exclusive",
        });
      }, file);
      await page.locator("nav [data-tab=resumo]").click();
      await addEntry(
        page,
        "Teste com arquivo bloqueado",
        "entrada",
        "0.03",
        "2026-12-03",
        "realizado",
      );
      const state = () =>
        page.evaluate(() =>
          JSON.parse(localStorage.getItem("contas-em-dia-backup-state-v1")),
        );
      await waitUntil(async () => !!(await state())?.lastError);
      const manual = await exportData(page);
      assert.equal(manual.revision, recreated.revision + 1);
      assert.equal(manual.items.at(-1).cents, 3);
      assert.equal((await state()).lastSuccessfulRevision, recreated.revision);
      assert.deepEqual(await read(), recreated);
      await page.evaluate(() => window.qaExclusiveWriter.abort());
      return {
        realFileAPI: "OPFS",
        pickerInjected: true,
        verifiedRevision: after.revision,
        recreatedRevision: recreated.revision,
        lockedFileError: (await state()).lastError,
        manualBackupRevision: manual.revision,
      };
    },
  );
}
// As fixtures foram serializadas pelos validadores das builds históricas RC8 e RC9.
async function compatibleBackups({ page, check }) {
  await check(
    "Importação de backups sintéticos da RC8 e RC9",
    "Registros, valores e saldo R$ 2.573,91 persistem em cada restauração.",
    async () => {
      const loaded = [];
      for (const version of ["rc8", "rc9"]) {
        const fixture = require("../fixtures/backup-" + version + ".json");
        await page.locator("nav [data-tab=ajustes]").click();
        page.once("dialog", (dialog) => dialog.accept());
        await fillBackup(page, fixture);
        await page
          .locator("#toast")
          .filter({ hasText: "Backup restaurado" })
          .waitFor();
        await page.reload();
        await page.locator(".brand").waitFor();
        assert.match(
          await page.locator(".highlight strong").innerText(),
          /2\.573,91/,
        );
        const actual = await exportData(page);
        assert.deepEqual(actual.items, fixture.items);
        assert.deepEqual(actual.limitCentsById, fixture.limitCentsById);
        loaded.push({
          version,
          records: actual.items.length,
          revision: actual.revision,
        });
      }
      return loaded;
    },
  );
}
module.exports = { browserFileBackup, compatibleBackups };
