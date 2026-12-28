import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test('R59: atalho Investir no celular registra um único aporte sem duplicar despesa ou reserva', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await montarAppDist(page);
  const abrir = () =>
    page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
  const d = page.getByRole('dialog');
  await abrir();
  await d.getByRole('button', { name: 'Investir', exact: true }).click();
  await expect(d.getByRole('button', { name: 'Mercado', exact: true })).toHaveCount(0);
  await d.getByRole('button', { name: 'Cadastrar CDB' }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'Novo CDB', exact: true }).click();
  await d.getByLabel('Data de início').fill('2027-01-01');
  await d.getByRole('button', { name: 'Salvar CDB' }).click();
  await expect(d).toHaveCount(0);

  await abrir();
  await d.getByRole('button', { name: 'Receita', exact: true }).click();
  await d.getByLabel('Valor').fill('3000,00');
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);

  await abrir();
  await d.getByRole('button', { name: 'Investir', exact: true }).click();
  await d.getByLabel('Valor (R$)').fill('300,00');
  await d.getByLabel('Origem do recurso').selectOption('reserva_salario');
  await expect(
    d.getByLabel('Origem do recurso').locator('option[value=reserva_personal]')
  ).toHaveText(/30%/);
  await d.getByRole('button', { name: 'Despesa', exact: true }).click();
  await d.getByLabel('Categoria', { exact: true }).selectOption('cat-mercado');
  await d.getByRole('button', { name: 'Investir', exact: true }).click();
  await expect(d.getByLabel('Valor (R$)')).toHaveValue('300,00');
  await d.getByRole('button', { name: 'Confirmar aporte' }).click();
  await expect(d).toHaveCount(0);

  const resultado = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('ContasEmDia2027DB');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['aportes', 'despesas', 'receitas', 'reservas']);
          const a = tx.objectStore('aportes').getAll();
          const d = tx.objectStore('despesas').count();
          const r = tx.objectStore('receitas').count();
          const res = tx.objectStore('reservas').getAll();
          tx.oncomplete = () => {
            resolve({
              aportes: a.result.map((x) => [x.valorCentavos, x.origemRecurso]),
              despesas: d.result,
              receitas: r.result,
              reservas: res.result.map((x) => x.valorObrigatorioCentavos),
            });
            db.close();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
  expect(resultado).toEqual({
    aportes: [[30000, 'reserva_salario']],
    despesas: 0,
    receitas: 1,
    reservas: [30000],
  });
});
