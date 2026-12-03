const assert = require('node:assert/strict');
const {exportData} = require('./flows.cjs');

// O seletor é substituído somente no teste. A escrita e a releitura usam um handle OPFS real.
async function browserFileBackup({page,check,waitUntil,addEntry}) {
  await check('Backup automático com arquivo OPFS real',
    'Confirma leitura do arquivo, recarrega vínculo, preserva backup manual se o arquivo some.', async () => {
      const file = 'qa-backup-sintetico.json';
      const initial = await exportData(page);
      await page.evaluate(file => {
        window.showSaveFilePicker = async () => {
          const root = await navigator.storage.getDirectory();
          return root.getFileHandle(file,{create:true});
        };
      },file);
      await page.locator('#link-file').click();
      await page.locator('#toast').filter({hasText:'Arquivo vinculado e cópia conferida'}).waitFor();
      // Lê por outro handle para validar os bytes realmente persistidos.
      const read = () => page.evaluate(async file => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle(file);
        return JSON.parse(await (await handle.getFile()).text());
      },file);
      assert.deepEqual(await read(),initial);
      await page.reload();
      await page.locator('.brand').waitFor();
      await addEntry(page,'Teste de backup OPFS','entrada','0.01','2026-12-03','realizado');
      await waitUntil(async () => (await read()).revision > initial.revision);
      const after = await exportData(page);
      assert.deepEqual(await read(),after);
      await page.evaluate(async file => (await navigator.storage.getDirectory()).removeEntry(file),file);
      await page.locator('nav [data-tab=resumo]').click();
      await addEntry(page,'Teste após remoção do arquivo','entrada','0.02','2026-12-03','realizado');
      const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('contas-em-dia-backup-state-v1')));
      await waitUntil(async () => !!(await state())?.lastError);
      const manual = await exportData(page);
      assert.equal(manual.revision,after.revision+1);
      assert.equal(manual.items.at(-1).cents,2);
      assert.equal((await state()).lastSuccessfulRevision,after.revision);
      return {realFileAPI:'OPFS',pickerInjected:true,verifiedRevision:after.revision,
        missingFileError:(await state()).lastError,manualBackupRevision:manual.revision};
    });
}
module.exports = {browserFileBackup};
