import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R60: barra lateral compacta, acessível e persistente; smartphone intacto', async ({
  page,
}) => {
  await montarAppDist(page);
  const lateral = page.getByRole('complementary', { name: 'Navegação principal' });
  const expandir = lateral.getByRole('button', { name: 'Expandir barra lateral' });
  const recolher = lateral.getByRole('button', { name: 'Recolher barra lateral' });
  const registros = lateral.getByRole('button', { name: 'Registros', exact: true });
  await expect(recolher).toBeVisible();
  expect((await lateral.boundingBox())?.width).toBe(248);
  await recolher.click();
  await expect(expandir).toHaveAttribute('aria-expanded', 'false');
  await expect(registros.locator('span')).toHaveClass('sr-only');
  expect((await lateral.boundingBox())?.width).toBe(72);
  await expect(lateral.getByRole('button', { name: 'Configurações' })).toBeInViewport();
  await registros.click();
  await expect(
    page.getByRole('heading', { name: 'Registros', exact: true })
  ).toBeVisible();
  await expect(registros).toHaveAttribute('aria-current', 'page');
  await expandir.click();
  await expect(recolher).toHaveAttribute('aria-expanded', 'true');
  expect((await lateral.boundingBox())?.width).toBe(248);
  await expect(registros.locator('span')).not.toHaveClass('sr-only');
  await page.reload();
  await expect(recolher).toBeVisible();
  await recolher.click();
  await page.reload();
  await expect(expandir).toBeVisible();
  await expect(
    lateral.getByRole('button', { name: 'Novo lançamento', exact: true })
  ).toHaveCount(0);
  await page
    .locator('header')
    .getByRole('button', { name: 'Novo lançamento', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar janela' }).click();
  await expect(dialog).toBeHidden();
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(expandir).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(lateral).toBeHidden();
  await expect(
    page
      .getByRole('navigation', { name: 'Navegação inferior' })
      .getByRole('button', { name: 'Investimentos' })
  ).toBeVisible();
});
