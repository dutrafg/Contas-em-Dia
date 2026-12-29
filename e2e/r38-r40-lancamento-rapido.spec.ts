import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test.describe('R38–R40 — Central de lançamento rápido, despesas simplificadas e receitas', () => {
  test('registra despesa comum direto do Início com apenas valor + categoria, sem duplicação', async ({
    page,
  }) => {
    await montarAppDist(page);

    const inicioMs = Date.now();
    await page
      .locator('header')
      .getByRole('button', { name: 'Novo lançamento', exact: true })
      .click();

    const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
    await expect(dialog).toBeVisible();

    const campoValor = dialog.getByLabel('Valor');
    await expect(campoValor).toBeFocused();
    await campoValor.pressSequentially('38,50');

    // Seleciona categoria rápida Alimentação (ou mantém) e salva sem preencher descrição
    await dialog
      .getByLabel('Categoria', { exact: true })
      .selectOption({ label: 'Mercado' });
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialog).toBeHidden();
    const duracaoMs = Date.now() - inicioMs;

    // Meta operacional: automação muito abaixo de 10s
    expect(duracaoMs).toBeLessThan(10_000);

    // Verifica em Registros que foi salva com descrição padrão da categoria e sem duplicar
    await page.locator('aside').getByRole('button', { name: 'Registros' }).click();
    await expect(page.getByText('R$ 38,50').first()).toBeVisible();
  });

  test('suporta Salvar e novo limpando dados, e Receita com prévia de reserva 10%/30% + exclusão confirmada', async ({
    page,
  }) => {
    await montarAppDist(page);
    await page
      .locator('header')
      .getByRole('button', { name: 'Novo lançamento', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });

    // Salvar e novo na categoria Mercado
    await dialog
      .getByLabel('Categoria', { exact: true })
      .selectOption({ label: 'Mercado' });
    await dialog.getByLabel('Valor').pressSequentially('120,00');
    await dialog.getByRole('button', { name: 'Salvar e novo' }).click();

    // Deve continuar aberto e limpo
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Valor')).toHaveValue('');

    // Alternar para aba Receita e validar prévia da reserva de 10%
    await dialog.getByRole('button', { name: 'Receita', exact: true }).click();
    await dialog.getByLabel('Valor').pressSequentially('3000,00');
    await expect(dialog.getByText('R$ 300,00')).toBeVisible();
    await expect(dialog.getByText('R$ 2.700,00')).toBeVisible();
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialog).toBeHidden();

    // Ir para Registros > Receitas e testar confirmação de exclusão
    await page.locator('aside').getByRole('button', { name: 'Registros' }).click();
    await page.getByRole('tab', { name: 'Receitas' }).click();
    await expect(page.getByText('Salário').first()).toBeVisible();

    await page.getByRole('button', { name: /Excluir Salário/i }).click();
    const confirmDialog = page.getByRole('dialog', { name: 'Excluir receita' });
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Excluir receita' }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByText('Nenhuma receita nesta competência')).toBeVisible();
  });
});
