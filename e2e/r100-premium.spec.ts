import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R100 Premium: paletas persistem nos dois temas e atalhos abrem fluxos reais', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  for (const nome of ['Despesa', 'Receita', 'Investir']) {
    await page
      .locator('.ced-quick')
      .getByRole('button', { name: nome, exact: true })
      .click();
    const modal = page.getByRole('dialog', { name: 'Novo lançamento' });
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('button', { name: nome, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await modal.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(modal).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Abrir configurações' }).click();
  for (const tema of ['Claro', 'Escuro']) {
    await page.getByRole('radio', { name: tema }).click();
    for (const [nome, id] of [
      ['Petróleo', 'petroleo'],
      ['Oceano', 'oceano'],
      ['Floresta', 'floresta'],
      ['Ameixa', 'ameixa'],
      ['Terracota', 'terracota'],
    ]) {
      const botao = page.getByRole('button', { name: nome, exact: true });
      await botao.click();
      await expect(botao).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('data-ced-palette', id);
    }
  }
  await page.reload();
  await page.getByRole('button', { name: 'Abrir configurações' }).click();
  await expect(
    page.getByRole('button', { name: 'Terracota', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-ced-palette', 'terracota');
});
