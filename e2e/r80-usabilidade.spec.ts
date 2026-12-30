import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R80: lançamento real, registros recentes, busca sem acento e competência preservada', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  const nav = page.getByRole('navigation', { name: 'Navegação inferior' });
  await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Valor').fill('25,50');
  await dialog.getByLabel('Descrição (opcional)').fill('Farmácia São José');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Movimentações recentes' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Farmácia São José/ })).toContainText(
    '25,50'
  );
  await page.getByRole('button', { name: /Farmácia São José/ }).click();
  await expect(nav.getByRole('button', { name: 'Registros' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await page.getByRole('button', { name: 'Filtrar +' }).click();
  await page
    .getByLabel('Pesquisar descrição, categoria ou estabelecimento')
    .fill('farmacia sao jose');
  await expect(page.getByText('Farmácia São José', { exact: true })).toBeVisible();
  await expect(
    page.getByText('1 registro · total da seleção (pagos e previstos)')
  ).toBeVisible();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await nav.getByRole('button', { name: 'Investimentos' }).click();
  await expect(page.getByText('Salário · percentual de cada receita')).toBeVisible();
  await expect(
    page.getByText('Personal trainer · percentual de cada receita')
  ).toBeVisible();
  await nav.getByRole('button', { name: 'Estatística' }).click();
  await page.getByText('Comparações e análises', { exact: true }).click();
  await expect(
    page.getByText('Trimestre até a data de referência', { exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Abrir configurações' }).click();
  await page.getByRole('link', { name: 'Dados e backups' }).click();
  await expect(
    page.getByRole('heading', { name: 'Backup, restauração e exportação' })
  ).toBeVisible();
});
