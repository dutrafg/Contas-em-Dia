import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';
import { readFile } from 'node:fs/promises';

test('R100: modal mantém o botão salvar acessível em viewport visual reduzido', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Valor').fill('17,50');
  // Simula a redução apenas do viewport visual; não é teste do teclado físico.
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { configurable: true, value: 360 });
    vv.dispatchEvent(new Event('resize'));
  });
  await expect.poll(async () => (await dialog.boundingBox())?.height).toBe(360);
  const salvar = dialog.getByRole('button', { name: 'Salvar', exact: true });
  await salvar.scrollIntoViewIfNeeded();
  const box = await salvar.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(361);
  await salvar.click();
  await expect(dialog).toHaveCount(0);
});

test('R100: reset solicita backup preventivo recuperável e preserva regras padrão', async ({
  page,
}) => {
  await montarAppDist(page);
  await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Valor').fill('27,50');
  await d.getByLabel('Descrição (opcional)').fill('R100 reset teste');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Configurações', exact: true })
    .click();
  await page.getByRole('button', { name: 'Reinicializar base' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Confirmar reinicialização' }).click();
  const arquivo = await download;
  const buffer = await readFile((await arquivo.path())!);
  const backup = JSON.parse(buffer.toString());
  expect(backup.dados.despesas[0].valorCentavos).toBe(2750);
  await expect(d).toHaveCount(0);
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'preventivo.json', mimeType: 'application/json', buffer });
  await page.getByRole('button', { name: 'Restaurar atomicamente' }).click();
  await expect(d).toHaveCount(0);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Registros', exact: true })
    .click();
  await expect(page.getByText('R100 reset teste', { exact: true })).toBeVisible();
});

test('R100: auditoria no navegador real exporta 43 resultados', async ({ page }) => {
  await montarAppDist(page);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Configurações', exact: true })
    .click();
  await page
    .getByText('Avançado — Central de Diagnóstico e auditoria local', { exact: true })
    .click();
  await page.getByRole('button', { name: 'Auditoria', exact: true }).click();
  await expect(page.getByText('PASS: 43', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar JSON', exact: true }).click();
  const arquivo = await download;
  await arquivo.saveAs('evidence/diagnostico-browser-r100.json');
  const rel = JSON.parse(
    await readFile('evidence/diagnostico-browser-r100.json', 'utf8')
  );
  expect(rel.resumo).toEqual({ total: 43, pass: 43, fail: 0, warn: 0, blocked: 0 });
});
