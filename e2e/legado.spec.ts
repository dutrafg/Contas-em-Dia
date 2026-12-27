import { test, expect } from '@playwright/test';
import { APP_ORIGIN } from './distServer';

test('R23 publicação: preserva dados da versão 1.6.8 e oferece acesso legado', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('pageerror', (erro) => erros.push(erro.message));
  const base = APP_ORIGIN;
  await page.goto(base + '/legado/index.html');
  await expect(page).toHaveTitle(/1\.6\.8/);
  const old = await page.evaluate(() => {
    const key = 'contas-em-dia-v1';
    const dados = {
      version: 1,
      items: [
        {
          id: 'teste-legado-1',
          title: 'Despesa fictícia de 2026',
          category: 'Mercado',
          type: 'saida',
          date: '2026-12-27',
          cents: 12500,
          status: 'realizado',
        },
      ],
      limits: { Mercado: 500, 'Cartão de crédito': 1000 },
      recurring: [],
      updatedAt: null,
    };
    localStorage.setItem(key, JSON.stringify(dados));
    return localStorage.getItem(key);
  });
  await page.goto(base + '/');
  await expect(page.getByText('Saldo livre para gastar', { exact: true })).toBeVisible();
  await expect(page.getByText('R$ 0,00', { exact: true }).first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByText('Saldo livre para gastar', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('contas-em-dia-v1'))).toEqual(
    old
  );
  await page.goto(base + '/legado/index.html');
  await expect(page).toHaveTitle(/1\.6\.8/);
  const registro = await page.evaluate(
    () => JSON.parse(localStorage.getItem('contas-em-dia-v1')!).items[0]
  );
  expect(registro.cents).toBe(12500);
  expect(registro.title).toBe('Despesa fictícia de 2026');
  expect(erros).toEqual([]);
});
