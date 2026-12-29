import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R62: no celular o botão global abre receita, mercado, crédito e aporte sem atalhos duplicados', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  const nav = page.getByRole('navigation', { name: 'Navegação inferior' });
  const fab = page.getByRole('button', { name: 'Novo lançamento rápido' });
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  const fechar = async () =>
    dialog.getByRole('button', { name: 'Fechar janela' }).click();
  await nav.getByRole('button', { name: 'Registros', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Nova despesa', exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Registrar primeira despesa', exact: true })
  ).toHaveCount(0);
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await expect(
    page.getByRole('button', { name: 'Nova receita', exact: true })
  ).toHaveCount(0);
  await fab.click();
  await expect(
    dialog.getByRole('button', { name: 'Receita', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await fechar();
  await page.getByRole('tab', { name: 'Mercado' }).click();
  await fab.click();
  await expect(dialog.getByLabel('Categoria', { exact: true })).toHaveValue(
    'cat-mercado'
  );
  await fechar();
  await nav.getByRole('button', { name: 'Cartões', exact: true }).click();
  await fab.click();
  await expect(
    dialog.getByRole('button', { name: 'Crédito', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await fechar();
  await nav.getByRole('button', { name: 'Investimentos', exact: true }).click();
  await fab.click();
  await expect(
    dialog.getByRole('button', { name: 'Investir', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    dialog.getByRole('button', { name: 'Cadastrar CDB', exact: true })
  ).toBeVisible();
});
