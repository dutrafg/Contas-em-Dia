import { expect, test, type Page } from '@playwright/test';
import { montarAppDist } from './distServer';
import { mkdir, readFile } from 'node:fs/promises';

async function abrir(page: Page) {
  await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  return page.getByRole('dialog', { name: 'Novo lançamento' });
}
test('R70: orçamento, calendário, duplicidade, privacidade e relatório real', async ({
  page,
}) => {
  await montarAppDist(page);
  const nav = page.locator('aside');
  await expect(
    page.getByRole('heading', { name: 'Meta mensal de investimento' })
  ).toBeVisible();
  let d = await abrir(page);
  await d.getByRole('button', { name: 'Receita', exact: true }).click();
  await d.getByLabel('Valor').fill('3000,00');
  await d.getByLabel('Descrição (opcional)').fill('Salário teste R70');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText('R$\u00a0300,00 meta prevista')).toBeVisible();
  await nav.getByRole('button', { name: 'Registros', exact: true }).click();
  await page.getByRole('tab', { name: 'Orçamentos' }).click();
  await page.getByRole('button', { name: 'Editar limite Mercado' }).click();
  await page.getByLabel('Limite Mercado (R$)').fill('100,00');
  await page.getByRole('button', { name: 'Salvar limite', exact: true }).click();
  await expect(page.getByText(/Limite R\$\s*100,00/)).toBeVisible();
  await page.getByRole('tab', { name: 'Mercado', exact: true }).click();
  await expect(page.getByText(/Limite: R\$\s*100,00/)).toBeVisible();
  async function despesa(prevista = false) {
    const form = await abrir(page);
    await form.getByLabel('Valor').fill(prevista ? '20,00' : '30,00');
    await form
      .getByLabel('Descrição (opcional)')
      .fill(prevista ? 'Conta prevista R70' : 'Mercado R70');
    if (prevista) {
      await form.getByRole('button', { name: /Mais opções/ }).click();
      await form.getByLabel('Situação').selectOption('prevista');
    }
    await form.getByRole('button', { name: 'Salvar', exact: true }).click();
    return form;
  }
  d = await despesa();
  await expect(d).toHaveCount(0);
  d = await despesa();
  await expect(
    d.getByRole('alert').filter({ hasText: 'Possível lançamento duplicado' })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await d.getByRole('alertdialog').getByRole('button', { name: 'Descartar' }).click();
  await expect(d).toHaveCount(0);
  d = await despesa(true);
  await expect(d).toHaveCount(0);
  await nav.getByRole('button', { name: 'Início', exact: true }).click();
  await page.getByRole('button', { name: 'Ver agenda completa' }).click();
  await expect(
    page.getByRole('heading', { name: 'Calendário financeiro' })
  ).toBeVisible();
  await page.getByRole('button', { name: /26\/01\/2027:/ }).click();
  await page.getByRole('button', { name: /Conta prevista R70/ }).click();
  await page.getByLabel('Data efetiva').fill('2027-01-26');
  await page.getByRole('button', { name: 'Confirmar pagamento' }).click();
  await expect(page.getByText('Registro confirmado.')).toBeVisible();
  await page.getByRole('button', { name: 'Ocultar valores financeiros' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-privacidade', 'oculta');
  await expect(page.getByRole('button', { name: 'Relatório mensal PDF' })).toBeDisabled();
  await expect(page.getByText(/R\$\s*3\.000,00/)).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Mostrar valores financeiros' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar valores financeiros' }).click();
  await nav.getByRole('button', { name: 'Estatística', exact: true }).click();
  // Exportação real, inclusive offline antes da primeira geração.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.context().setOffline(true);
  const pdfPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Relatório mensal PDF' }).click();
  const download = await pdfPromise;
  await mkdir('test-results/r70', { recursive: true });
  await download.saveAs('test-results/r70/relatorio-mensal-direto.pdf');
  const bytes = await readFile('test-results/r70/relatorio-mensal-direto.pdf');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.toString('latin1')).toContain('R$ 50,00');
  expect(download.suggestedFilename()).toBe('contas-em-dia-relatorio-2027-01.pdf');
  await page.context().setOffline(false);
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Imprimir', exact: true }).click();
  const popup = await popupPromise;
  await expect(
    popup.getByRole('heading', { name: 'Contas em Dia · Relatório financeiro' })
  ).toBeVisible();
  await expect(popup.getByText('Despesas pagas (inclui faturas)')).toBeVisible();
  await expect(popup.getByText(/R\$\s*50,00/).first()).toBeVisible();
  await mkdir('test-results/r70', { recursive: true });
  const pdf = await popup.pdf({
    path: 'test-results/r70/relatorio-mensal.pdf',
    format: 'A4',
    printBackground: true,
  });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await popup.close();
  // Dados reais do ambiente de teste após confirmação: somente dois registros, ambos pagos.
  const valores = await page.evaluate(
    () =>
      new Promise<number[]>((res, rej) => {
        const q = indexedDB.open('ContasEmDia2027DB');
        q.onerror = () => rej(q.error);
        q.onsuccess = () => {
          const db = q.result;
          const a = db.transaction('despesas').objectStore('despesas').getAll();
          a.onsuccess = () => {
            res(a.result.map((x) => x.valorCentavos).sort((x, y) => x - y));
            db.close();
          };
        };
      })
  );
  expect(valores).toEqual([2000, 3000]);
});

test('R70: inspeção de larguras e controles de privacidade acessíveis', async ({
  page,
}) => {
  await montarAppDist(page);
  await mkdir('test-results/r70', { recursive: true });
  for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    for (const secao of [
      'Início',
      'Registros',
      'Cartões',
      'Investimentos',
      'Estatística',
    ]) {
      const nav =
        width < 768
          ? page.getByRole('navigation', { name: 'Navegação inferior' })
          : page.locator('aside');
      await nav.getByRole('button', { name: secao, exact: true }).click();
      await expect(
        page.getByRole('heading', { name: secao, exact: true }).first()
      ).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow, `${width} ${secao}`).toBe(false);
    }
    if ([390, 768, 1440].includes(width)) {
      await (
        width < 768
          ? page.getByRole('navigation', { name: 'Navegação inferior' })
          : page.locator('aside')
      )
        .getByRole('button', { name: 'Início', exact: true })
        .click();
      await page.screenshot({
        path: `test-results/r70/dashboard-${width}.png`,
        fullPage: true,
      });
    }
  }
});
