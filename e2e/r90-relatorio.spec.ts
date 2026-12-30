import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R90: telas legíveis em sete larguras, filtros e navegação simplificados', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await montarAppDist(page);
  for (const width of [320, 360, 375, 390, 412, 768, 1366]) {
    await page.setViewportSize({ width, height: 812 });
    const nav = page.getByRole('navigation', {
      name: width < 768 ? 'Navegação inferior' : 'Seções do aplicativo',
    });
    for (const nome of [
      'Início',
      'Registros',
      'Cartões',
      'Investimentos',
      'Estatística',
    ]) {
      await nav.getByRole('button', { name: nome, exact: true }).click();
      await expect(
        page.getByRole('heading', { name: nome, exact: true, level: 1 })
      ).toBeVisible();
      const dimensoes = await page.evaluate(() => {
        const titulo = document.querySelector('h1')!;
        return {
          largura: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
          titulo: titulo.scrollWidth,
          tituloCaixa: titulo.clientWidth,
        };
      });
      expect(dimensoes.largura, `${nome} (${width}px)`).toBeLessThanOrEqual(
        dimensoes.viewport + 2
      );
      expect(dimensoes.titulo, `Título ${nome} (${width}px)`).toBeLessThanOrEqual(
        dimensoes.tituloCaixa + 2
      );
    }
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Registros', exact: true }).click();
  await expect(
    page.getByLabel('Pesquisar descrição, categoria ou estabelecimento')
  ).toBeHidden();
  await page.getByRole('button', { name: 'Filtrar +' }).click();
  await expect(
    page.getByLabel('Pesquisar descrição, categoria ou estabelecimento')
  ).toBeVisible();
});

test('R90: versão candidata recarrega offline pelo Service Worker e mantém registro', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByText('Saldo livre para gastar', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Valor').fill('17,50');
  await dialog.getByLabel('Descrição (opcional)').fill('R90 compra offline');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: 'Registros', exact: true }).click();
  await expect(page.getByText('R90 compra offline', { exact: true })).toBeVisible();
  await context.setOffline(false);
});

test('R90: confirmação desktop flutua sem deslocar a área principal', async ({
  page,
}) => {
  await montarAppDist(page);
  const antes = await page.locator('main').boundingBox();
  await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Valor').fill('25,00');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(
    page.getByText('Despesa registrada com sucesso.', { exact: true })
  ).toBeVisible();
  const depois = await page.locator('main').boundingBox();
  expect(depois?.y).toBe(antes?.y);
});
