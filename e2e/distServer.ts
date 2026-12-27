import type { Page } from '@playwright/test';

export const APP_ORIGIN = process.env.CONTAS_TEST_ORIGIN ?? 'http://127.0.0.1:4174';
/** Servidor HTTP real: Service Worker, caches, downloads e IndexedDB nativos. */
export async function montarAppDist(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2027-01-26T12:00:00-03:00'));
  await page.goto(APP_ORIGIN, { waitUntil: 'domcontentloaded' });
  await page.getByText('Saldo livre para gastar', { exact: true }).waitFor();
}
