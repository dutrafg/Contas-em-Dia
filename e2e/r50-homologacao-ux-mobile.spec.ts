import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test.describe('R50 — Homologação UX móvel, favoritos, busca global, fechamento mensal e Configurações', () => {
  test('mobile 390x844: FAB não sobrepõe navegação inferior e registra despesa em <10s', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await montarAppDist(page);

    const fab = page.getByRole('button', { name: 'Novo lançamento rápido' });
    const navInferior = page.getByRole('navigation', { name: 'Navegação inferior' });
    await expect(fab).toBeVisible();
    await expect(navInferior).toBeVisible();

    const fabBox = await fab.boundingBox();
    const navBox = await navInferior.boundingBox();
    expect(fabBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    // Garante ausência de sobreposição entre FAB e barra inferior
    expect((fabBox?.y ?? 0) + (fabBox?.height ?? 0)).toBeLessThanOrEqual(navBox?.y ?? 0);

    // Cronometra fluxo móvel de despesa comum (apenas valor + categoria)
    const inicio = Date.now();
    await fab.click();
    const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Valor').pressSequentially('27,90');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialog).toBeHidden();
    const tempoAutomacaoMs = Date.now() - inicio;
    expect(tempoAutomacaoMs).toBeLessThan(10_000);

    // Verifica ausência de overflow horizontal
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowX).toBe(false);
  });

  test('favoritos pré-preenchem sem auto-salvar, busca global cruza meses e fechamento mensal renderiza', async ({
    page,
  }) => {
    await montarAppDist(page);

    // 1. Criar favorito na Central de Lançamento Rápido
    await page
      .locator('header')
      .getByRole('button', { name: 'Novo lançamento', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
    await dialog.getByLabel('Valor').pressSequentially('18,50');
    await dialog.getByLabel(/Descrição/).pressSequentially('Café da manhã');
    await dialog.getByRole('button', { name: 'Favoritar' }).click();
    await expect(dialog.getByRole('button', { name: /^Café da manhã/ })).toBeVisible();

    // Fechar sem salvar (descartar)
    await page.keyboard.press('Escape');
    const alerta = dialog.getByRole('alertdialog');
    await expect(alerta).toBeVisible();
    await alerta.getByRole('button', { name: 'Descartar' }).click();
    await expect(dialog).toBeHidden();

    // Reabrir e tocar no favorito -> deve apenas pré-preencher (não salvar automaticamente)
    await page
      .locator('header')
      .getByRole('button', { name: 'Novo lançamento', exact: true })
      .click();
    await dialog.getByRole('button', { name: /^Café da manhã/ }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Valor')).toHaveValue('18,50');
    await expect(dialog.getByLabel(/Descrição/)).toHaveValue('Café da manhã');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialog).toBeHidden();

    // 2. Ir para Registros e validar busca global em todos os meses
    await page.locator('aside').getByRole('button', { name: 'Registros' }).click();
    await expect(page.getByText('Café da manhã', { exact: true })).toBeVisible();
    // Avançar para Fevereiro/2027 e buscar globalmente
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(page.getByText('Nenhuma despesa nesta competência')).toBeVisible();
    await page.getByLabel('Buscar em todos os meses').check();
    await page.getByLabel(/Pesquisar descrição/).fill('Café');
    await expect(page.getByText('Café da manhã', { exact: true })).toBeVisible();

    // 3. Estatística -> Fechamento mensal visível
    await page.locator('aside').getByRole('button', { name: 'Estatística' }).click();
    await expect(page.getByText(/Fechamento mensal/)).toBeVisible();

    // 4. Configurações -> 4 seções + Avançado carrega Central de Diagnóstico sob demanda
    await page.locator('aside').getByRole('button', { name: 'Configurações' }).click();
    await expect(page.getByRole('link', { name: 'Preferências' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Categorias' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Dados e backups' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Diagnóstico' })).toBeVisible();

    await page.getByText(/Avançado — Central de Diagnóstico/).click();
    await expect(
      page.getByRole('heading', { name: 'Central de Diagnóstico' })
    ).toBeVisible();
  });
});
