import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('Premium: guia, conta fixa, gráfico, projeção e seleção animada de categoria', async ({
  page,
}) => {
  await montarAppDist(page);
  const guia = page.locator('.ced-guide');
  await expect(guia).toBeVisible();
  await guia.getByRole('button', { name: /Registrar renda/ }).click();
  const d = page.getByRole('dialog', { name: 'Novo lançamento' });
  await d.getByLabel('Valor').fill('3000,00');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(guia.getByText('2/3 etapas', { exact: false })).toBeVisible();
  if (!(await guia.getByRole('button', { name: /Cadastrar conta fixa/ }).isVisible()))
    await guia.locator('summary').click();
  await guia.getByRole('button', { name: /Cadastrar conta fixa/ }).click();
  await expect(d.getByLabel('Tipo', { exact: true })).toHaveValue('fixa');
  await d.getByLabel('Valor').fill('120,00');
  await d.getByLabel('Descrição (opcional)').fill('Conta fixa teste');
  await d.getByLabel('Situação').selectOption('prevista');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(guia).toHaveCount(0);
  await expect(
    page.locator('.ced-bill-groups').getByText('Hoje e próximos 7 dias', { exact: false })
  ).toBeVisible();
  await page.getByText('Como é calculada a projeção?', { exact: true }).click();
  await expect(page.locator('.ced-projection')).toHaveAttribute('open', '');
  await page
    .locator('header')
    .getByRole('button', { name: 'Novo lançamento', exact: true })
    .click();
  await d.getByRole('button', { name: 'Todas as categorias' }).click();
  const group = d.getByRole('group', { name: 'Categorias rápidas' });
  const mercado = group.getByRole('button', { name: 'Mercado', exact: true });
  const saude = group.getByRole('button', { name: 'Saúde', exact: true });
  await saude.click();
  await expect(saude).toHaveAttribute('aria-pressed', 'true');
  await expect(d.getByLabel('Categoria', { exact: true })).toHaveValue('cat-saude');
  expect(
    await saude
      .locator('.ced-category-icon')
      .evaluate((el) => getComputedStyle(el).animationName)
  ).toBe('ced-category-pop');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mercado.click();
  expect(
    await mercado
      .locator('.ced-category-icon')
      .evaluate((el) => getComputedStyle(el).animationName)
  ).toBe('none');
  await expect(d.getByLabel('Categoria', { exact: true })).toHaveValue('cat-mercado');
  await d.getByLabel('Valor').fill('75,00');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(
    page.locator('.ced-spending').getByRole('img', { name: 'Mercado: 100% das compras' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ocultar valores financeiros' }).click();
  await expect(page.locator('.ced-spending').getByRole('img')).toHaveCount(0);
  await expect(page.getByText('Gráfico oculto por privacidade.')).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar valores financeiros' }).click();
  await expect(page.locator('.ced-spending').getByRole('img')).toHaveCount(1);
});

test('Premium: cinco paletas, temas e seis telas em cinco larguras', async ({ page }) => {
  await montarAppDist(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const nav = page.locator('aside');
  for (const tema of ['Claro', 'Escuro']) {
    await nav.getByRole('button', { name: 'Configurações', exact: true }).click();
    await page.getByRole('radio', { name: tema, exact: true }).click();
    for (const paleta of ['Petróleo', 'Oceano', 'Floresta', 'Ameixa', 'Terracota']) {
      const p = page
        .getByRole('group', { name: 'Paleta de cores' })
        .getByRole('button', { name: paleta, exact: true });
      await p.click();
      await expect(p).toHaveAttribute('aria-pressed', 'true');
      await nav.getByRole('button', { name: 'Início', exact: true }).click();
      const hero = page.locator('.ced-hero');
      await expect(hero).toBeVisible();
      expect(await hero.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
        'linear-gradient'
      );
      await nav.getByRole('button', { name: 'Configurações', exact: true }).click();
    }
  }
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const menu =
      width < 768 ? page.getByRole('navigation', { name: 'Navegação inferior' }) : nav;
    for (const tela of [
      'Início',
      'Registros',
      'Cartões',
      'Investimentos',
      'Estatística',
      'Configurações',
    ]) {
      const b = menu.getByRole('button', { name: tela, exact: true });
      if (await b.count()) await b.click();
      else
        await page
          .locator('header')
          .getByRole('button', { name: 'Abrir configurações', exact: true })
          .click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
      ).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});
