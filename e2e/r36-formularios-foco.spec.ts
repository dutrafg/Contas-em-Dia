import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test.describe('R36 — Correções críticas de foco e isolamento de estado em formulários', () => {
  test('mantém foco ao digitar caractere por caractere, aceita Backspace, espaços e Tab', async ({
    page,
  }) => {
    await montarAppDist(page);
    await page.locator('aside').getByRole('button', { name: 'Registros' }).click();
    await page.getByRole('button', { name: 'Nova despesa' }).click();

    const dialog = page.getByRole('dialog', { name: 'Registrar despesa' });
    await expect(dialog).toBeVisible();

    const campoDescricao = dialog.getByLabel('Descrição');
    // Foco inicial deve ir direto para o campo prioritário (data-autofocus)
    await expect(campoDescricao).toBeFocused();

    // Digitar "Padaria" caractere por caractere (bug P0 original deixava só "P")
    await campoDescricao.pressSequentially('Padaria');
    await expect(campoDescricao).toHaveValue('Padaria');
    await expect(campoDescricao).toBeFocused();

    // Espaço + continuação + Backspace
    await campoDescricao.pressSequentially(' do Bairro X');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await campoDescricao.pressSequentially(' Central');
    await expect(campoDescricao).toHaveValue('Padaria do Bairro Central');

    // Navegar via Tab para o campo Valor e digitar números sequencialmente
    await page.keyboard.press('Tab');
    const campoValor = dialog.getByLabel('Valor (R$)');
    await expect(campoValor).toBeFocused();
    await campoValor.pressSequentially('45,90');
    await expect(campoValor).toHaveValue('45,90');

    // Salvar e verificar ausência de duplicação
    await dialog.getByRole('button', { name: /Confirmar despesa|Salvar/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Padaria do Bairro Central')).toHaveCount(1);
  });

  test('impede vazamento de estado entre edição, cancelamento, duplicação e novo registro', async ({
    page,
  }) => {
    await montarAppDist(page);
    await page.locator('aside').getByRole('button', { name: 'Registros' }).click();

    // Criar registro inicial "Aluguel"
    await page.getByRole('button', { name: 'Nova despesa' }).click();
    const dialogCriar = page.getByRole('dialog');
    await dialogCriar.getByLabel('Descrição').pressSequentially('Aluguel');
    await dialogCriar.getByLabel('Valor (R$)').pressSequentially('1500,00');
    await dialogCriar.getByRole('button', { name: /Confirmar despesa|Salvar/i }).click();
    await expect(dialogCriar).toBeHidden();

    // Abrir edição de "Aluguel"
    await page.getByRole('button', { name: 'Editar Aluguel' }).click();
    const dialogEditar = page.getByRole('dialog', { name: 'Editar despesa' });
    await expect(dialogEditar.getByLabel('Descrição')).toHaveValue('Aluguel');
    await expect(dialogEditar.getByLabel('Valor (R$)')).toHaveValue('1500,00');

    // Cancelar edição
    await dialogEditar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogEditar).toBeHidden();

    // Abrir "Nova despesa": campos DEVEM estar limpos (sem "Aluguel" nem "1500,00")
    await page.getByRole('button', { name: 'Nova despesa' }).click();
    const dialogNova = page.getByRole('dialog', { name: 'Registrar despesa' });
    await expect(dialogNova.getByLabel('Descrição')).toHaveValue('');
    await expect(dialogNova.getByLabel('Valor (R$)')).toHaveValue('');

    // Testar Escape com alteração não salva -> exige confirmação de descarte
    await dialogNova.getByLabel('Descrição').pressSequentially('Rascunho');
    await page.keyboard.press('Escape');
    const alertaDescarte = dialogNova.getByRole('alertdialog');
    await expect(alertaDescarte).toBeVisible();
    await alertaDescarte.getByRole('button', { name: 'Descartar' }).click();
    await expect(dialogNova).toBeHidden();

    // Duplicar "Aluguel" e depois abrir "Nova despesa" -> continua limpo
    await page.getByRole('button', { name: 'Duplicar Aluguel' }).click();
    await expect(page.getByText('Aluguel')).toHaveCount(2);

    await page.getByRole('button', { name: 'Nova despesa' }).click();
    await expect(dialogNova.getByLabel('Descrição')).toHaveValue('');
    await expect(dialogNova.getByLabel('Valor (R$)')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(dialogNova).toBeHidden();
  });
});
