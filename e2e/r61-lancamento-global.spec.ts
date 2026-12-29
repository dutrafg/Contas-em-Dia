import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R61: lançamento global único no cabeçalho em todas as telas maiores', async ({
  page,
}) => {
  await montarAppDist(page);
  const lateral = page.getByRole('complementary', { name: 'Navegação principal' });
  const botao = page.getByRole('button', { name: 'Novo lançamento', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  for (const nome of [
    'Início',
    'Registros',
    'Cartões',
    'Investimentos',
    'Estatística',
    'Configurações',
  ]) {
    await lateral.getByRole('button', { name: nome, exact: true }).click();
    await expect(
      page.locator('header').getByRole('button', { name: 'Novo lançamento', exact: true })
    ).toBeVisible();
    await expect(botao).toHaveCount(1);
    await expect(
      lateral.getByRole('button', { name: 'Novo lançamento', exact: true })
    ).toHaveCount(0);
    await botao.click();
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Investir', exact: true })
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(dialog).toBeHidden();
  }
  await lateral.getByRole('button', { name: 'Início', exact: true }).click();
  await lateral.getByRole('button', { name: 'Expandir barra lateral' }).click();
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(botao).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(botao).toHaveCount(0);
  const fab = page.getByRole('button', { name: 'Novo lançamento rápido', exact: true });
  await expect(fab).toHaveCount(1);
  await expect(fab).toBeVisible();
  await fab.click();
  await expect(dialog).toBeVisible();
});
