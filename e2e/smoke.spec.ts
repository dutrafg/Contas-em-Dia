import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('carrega fundação com base zerada e navega destinos', async ({ page }) => {
  await montarAppDist(page);

  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible();
  await expect(page.getByText('R$ 0,00').first()).toBeVisible();

  await page.locator('aside').getByRole('button', { name: 'Registros' }).click();
  await expect(page.locator('main')).toBeVisible();

  await page.locator('aside').getByRole('button', { name: 'Configurações' }).click();
  await expect(page.locator('main')).toBeVisible();
});
