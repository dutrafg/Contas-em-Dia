import { test, expect } from '@playwright/test';
import { montarAppDist } from './distServer';

test('D02: previsão no crédito é editada e confirmada como compra única', async ({
  page,
}) => {
  await montarAppDist(page);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Cartões', exact: true })
    .click();
  await page.getByRole('button', { name: 'Novo cartão', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Nome do cartão').fill('Inter R58');
  await d.getByLabel(/Limite bancário/).fill('5000,00');
  await d.getByLabel(/Limite pessoal/).fill('2000,00');
  await d.getByLabel('Dia fechamento').fill('31');
  await d.getByLabel('Dia vencimento').fill('10');
  await d.getByRole('button', { name: 'Salvar cartão' }).click();
  await expect(d).toHaveCount(0);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Registros', exact: true })
    .click();
  await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Descrição (opcional)').fill('Compra prevista R58');
  await d.getByLabel(/Valor/).fill('120,00');
  await d.getByLabel('Categoria', { exact: true }).selectOption('cat-mercado');
  await d.getByRole('button', { name: 'Outra data' }).click();
  await d.getByLabel('Data', { exact: true }).fill('2027-01-10');
  await d.getByRole('button', { name: 'Crédito', exact: true }).click();
  await d.getByLabel('Cartão', { exact: true }).selectOption({ label: 'Inter R58' });
  await d.getByRole('button', { name: /Mais opções/ }).click();
  await d.getByLabel('Situação').selectOption('prevista');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText('Compra prevista R58', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Editar Compra prevista R58' }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Situação').selectOption('realizada');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText('Compra prevista R58', { exact: true })).toHaveCount(1);
  const resultado = await page.evaluate(
    () =>
      new Promise<number[]>((resolve, reject) => {
        const req = indexedDB.open('ContasEmDia2027DB');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['despesas', 'comprasCartao', 'faturas']);
          const qs = ['despesas', 'comprasCartao', 'faturas'].map((t) =>
            tx.objectStore(t).count()
          );
          tx.oncomplete = () => {
            resolve(qs.map((q) => q.result));
            db.close();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
  expect(resultado).toEqual([1, 1, 1]);
});

test('D04 D06: favorito reseta situação e tipo; confirmação no fluxo da página', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel(/^Valor/).fill('42,00');
  await d.getByLabel('Descrição (opcional)').fill('Farmácia R58');
  await d.getByRole('button', { name: 'Favoritar' }).click();
  await d.getByRole('button', { name: /Mais opções/i }).click();
  await d.getByLabel('Tipo').selectOption('fixa');
  await d.getByLabel('Situação').selectOption('prevista');
  await d.getByRole('button', { name: /^Farmácia R58/ }).click();
  await expect(d.getByLabel('Tipo')).toHaveValue('variavel');
  await expect(d.getByLabel('Situação')).toHaveValue('realizada');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
  const aviso = page.getByText('Despesa registrada com sucesso.', { exact: true });
  await expect(aviso).toBeVisible();
  const overlap = await aviso.evaluate((el) => {
    const status = el.closest('[aria-live]')!;
    const main = document.querySelector('main')!;
    return status.getBoundingClientRect().bottom > main.getBoundingClientRect().top + 1;
  });
  expect(overlap).toBe(false);
});
