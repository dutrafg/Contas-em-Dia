import { expect, test, type Page } from '@playwright/test';
import { montarAppDist } from './distServer';
import { readFile } from 'node:fs/promises';

async function navegar(p: Page, nome: string) {
  await p.locator('aside').getByRole('button', { name: nome, exact: true }).click();
}
async function ler<T = Record<string, unknown>>(p: Page, tabela: string): Promise<T[]> {
  return p.evaluate(
    (t) =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open('ContasEmDia2027DB');
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const db = r.result;
          const q = db.transaction(t).objectStore(t).getAll();
          q.onsuccess = () => {
            resolve(q.result);
            db.close();
          };
          q.onerror = () => reject(q.error);
        };
      }),
    tabela
  );
}
async function total(p: Page, tabela: string, campo: string) {
  const dados = await ler(p, tabela);
  return dados.reduce((s, r) => s + Number(r[campo]), 0);
}
async function receita(
  p: Page,
  nome: string,
  valor: string,
  origem = 'salario',
  data = '2027-01-05'
) {
  await navegar(p, 'Registros');
  await p.getByRole('tab', { name: 'Receitas', exact: true }).click();
  await p.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Descrição (opcional)').fill(nome);
  await d.getByLabel(/Valor/).fill(valor);
  await d.getByLabel('Origem').selectOption(origem);
  await d.getByRole('button', { name: 'Outra data' }).click();
  await d.getByLabel('Data', { exact: true }).fill(data);
  await d.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(d).toHaveCount(0);
}
async function despesa(p: Page, nome: string, valor: string, data = '2027-01-10') {
  await navegar(p, 'Registros');
  await p.getByRole('tab', { name: 'Despesas', exact: true }).click();
  await p.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Descrição (opcional)').fill(nome);
  await d.getByLabel(/Valor/).fill(valor);
  await d.getByLabel('Categoria', { exact: true }).selectOption('cat-mercado');
  await d.getByRole('button', { name: 'Pix', exact: true }).click();
  await d.getByRole('button', { name: 'Outra data' }).click();
  await d.getByLabel('Data', { exact: true }).fill(data);
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
}
async function cartao(p: Page) {
  await navegar(p, 'Cartões');
  await p.getByRole('button', { name: 'Novo cartão', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Nome do cartão').fill('Inter teste');
  await d.getByLabel(/Limite bancário/).fill('5000,00');
  await d.getByLabel(/Limite pessoal/).fill('2000,00');
  await d.getByLabel('Dia fechamento').fill('31');
  await d.getByLabel('Dia vencimento').fill('10');
  await d.getByRole('button', { name: 'Salvar cartão' }).click();
  await expect(d).toHaveCount(0);
}
async function compra(p: Page) {
  await cartao(p);
  await p.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Descrição (opcional)').fill('Compra teste');
  await d.getByLabel('Valor', { exact: true }).fill('1200,00');
  await d.getByLabel('Parcelas').fill('12');
  await expect(d.getByText('Impacto estimado nas próximas faturas (12x):')).toBeVisible();
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
}
async function cdb(p: Page) {
  await navegar(p, 'Investimentos');
  await p.getByRole('button', { name: 'Novo CDB', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Nome do CDB').fill('CDB teste');
  await d.getByLabel('Data de início').fill('2027-01-05');
  await d.getByRole('button', { name: 'Salvar CDB' }).click();
  await expect(d).toHaveCount(0);
}
async function aporte(p: Page) {
  await cdb(p);
  await p.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel(/Valor/).fill('1000,00');
  await d.getByLabel('Data', { exact: true }).fill('2027-01-20');
  await d.getByRole('button', { name: 'Confirmar aporte' }).click();
  await expect(d).toHaveCount(0);
}
function saldo(p: Page) {
  return p
    .getByText('Saldo livre para gastar', { exact: true })
    .locator('..')
    .locator('p')
    .nth(1);
}
let erros: string[] = [];
test.beforeEach(async ({ page }) => {
  erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await montarAppDist(page);
});
test.afterEach(() => expect(erros).toEqual([]));
test('E2E-01 estado inicial zerado', async ({ page: p }) => {
  expect(await ler(p, 'receitas')).toHaveLength(0);
  expect(await ler(p, 'despesas')).toHaveLength(0);
  await expect(saldo(p)).toHaveText(/R\$\s*0,00/);
});
test('E2E-02 salário e reserva 10%', async ({ page: p }) => {
  await receita(p, 'Salário', '3000,00');
  expect(await total(p, 'reservas', 'valorObrigatorioCentavos')).toBe(30000);
});
test('E2E-03 personal e reserva 30%', async ({ page: p }) => {
  await receita(p, 'Personal', '1000,00', 'personal');
  expect(await total(p, 'reservas', 'valorObrigatorioCentavos')).toBe(30000);
});
test('E2E-04 mercado', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(30000);
});
test('E2E-05 edição e exclusão de despesa', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  await p.getByRole('button', { name: 'Editar Mercado teste' }).click();
  await p.getByRole('dialog').getByLabel(/Valor/).fill('320,00');
  await p.getByRole('dialog').locator('button[type=submit]').click();
  await expect.poll(() => total(p, 'despesas', 'valorCentavos')).toBe(32000);
  await p.getByRole('button', { name: 'Excluir Mercado teste' }).click();
  await expect.poll(() => ler(p, 'despesas')).toHaveLength(0);
});
test('E2E-06 cartão e datas', async ({ page: p }) => {
  await cartao(p);
  expect((await ler(p, 'cartoes'))[0]).toMatchObject({
    diaFechamento: 31,
    diaVencimento: 10,
    limitePessoalCentavos: 200000,
  });
});
test('E2E-07 compra parcelada', async ({ page: p }) => {
  await compra(p);
  expect(await ler(p, 'parcelasCartao')).toHaveLength(12);
  expect(await total(p, 'parcelasCartao', 'valorCentavos')).toBe(120000);
  expect(await ler(p, 'despesas')).toHaveLength(1);
});
test('E2E-08 pagamento parcial e integral', async ({ page: p }) => {
  await compra(p);
  for (const valor of ['40,00', '60,00']) {
    await p.getByRole('button', { name: /Pagar fatura/ }).click();
    const d = p.getByRole('dialog');
    await d.getByLabel(/Valor a pagar/).fill(valor);
    await d.getByLabel(/Data do pagamento/).fill('2027-01-26');
    await d.getByRole('button', { name: 'Confirmar pagamento' }).click();
    await expect(d).toHaveCount(0);
  }
  expect(await total(p, 'pagamentosFatura', 'valorCentavos')).toBe(10000);
  expect(
    (await ler(p, 'faturas')).find((f) => f.competencia === '2027-01')
  ).toMatchObject({ situacao: 'paga', valorPagoCentavos: 10000 });
});
test('E2E-09 estorno', async ({ page: p }) => {
  await compra(p);
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Estornar Compra teste' }).click();
  await expect.poll(async () => (await ler(p, 'comprasCartao'))[0]?.estornada).toBe(true);
  expect(await ler(p, 'despesas')).toHaveLength(0);
});
test('E2E-10 limite mercado', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  await p.getByRole('tab', { name: 'Mercado', exact: true }).click();
  await p.getByLabel(/Definir limite do mês/).fill('200,00');
  await p.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect.poll(() => total(p, 'orcamentos', 'limiteCentavos')).toBe(20000);
  await navegar(p, 'Início');
  await expect(
    p
      .getByText('Limite de mercado', { exact: true })
      .locator('xpath=ancestor::section[1]')
  ).toContainText(/300,00/);
});
test('E2E-11 limite cartão global', async ({ page: p }) => {
  await compra(p);
  await p.getByLabel(/Limite global pessoal/).fill('80,00');
  await p.getByRole('button', { name: 'Salvar limite global' }).click();
  await expect.poll(() => total(p, 'orcamentos', 'limiteCentavos')).toBe(8000);
  await navegar(p, 'Início');
  await expect(
    p
      .getByText('Limite pessoal de cartões', { exact: true })
      .locator('xpath=ancestor::section[1]')
  ).toContainText(/80,00/);
});
test('E2E-12 projeção dia 26', async ({ page: p }) => {
  await receita(p, 'Salário', '3000,00');
  await despesa(p, 'Mercado A', '300,00');
  await despesa(p, 'Mercado B', '300,00', '2027-01-26');
  await navegar(p, 'Início');
  await expect(p.getByText(/Projeção para o fim do mês:/)).toContainText(/1\.984,62/);
});
test('E2E-13 aporte', async ({ page: p }) => {
  await aporte(p);
  expect(await total(p, 'aportes', 'valorCentavos')).toBe(100000);
  await expect(
    p.getByText('Patrimônio investido (Edição 2027)').locator('..')
  ).toContainText(/1\.000,00/);
});
test('E2E-14 resgate', async ({ page: p }) => {
  await aporte(p);
  await p.getByRole('button', { name: 'Resgatar', exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel(/Valor bruto/).fill('200,00');
  await d.getByLabel('Data', { exact: true }).fill('2027-01-26');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  expect(await total(p, 'resgates', 'valorLiquidoCentavos')).toBe(20000);
});
test('E2E-15 conciliação', async ({ page: p }) => {
  await aporte(p);
  await p.getByRole('button', { name: 'Atualizar saldo do banco' }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel(/Saldo líquido/).fill('1020,00');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  expect((await ler(p, 'investimentos'))[0]).toMatchObject({
    saldoInformadoBancoCentavos: 102000,
  });
});
test('E2E-16 reserva emergência', async ({ page: p }) => {
  await navegar(p, 'Investimentos');
  await p.getByRole('button', { name: /Emergência/ }).click();
  await p.getByRole('button', { name: /Registrar retirada/ }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel(/Valor/).fill('250,00');
  await d.getByLabel(/Motivo/).fill('Urgência teste');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  expect(await total(p, 'emergencias', 'valorRetiradoCentavos')).toBe(25000);
});
async function baixarBackup(p: Page) {
  await navegar(p, 'Configurações');
  const promessa = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Exportar backup JSON' }).click();
  return readFile((await (await promessa).path())!);
}
test('E2E-17 backup e restauração', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  const buf = await baixarBackup(p);
  await navegar(p, 'Registros');
  await p.getByRole('button', { name: 'Excluir Mercado teste' }).click();
  await expect.poll(() => ler(p, 'despesas')).toHaveLength(0);
  await navegar(p, 'Configurações');
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: buf });
  await p.getByRole('button', { name: 'Restaurar atomicamente' }).click();
  await expect.poll(() => total(p, 'despesas', 'valorCentavos')).toBe(30000);
});
test('E2E-18 rejeitar backup inválido', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  await navegar(p, 'Configurações');
  await p.locator('input[type=file]').setInputFiles({
    name: 'inv.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(p.getByText(/Registro inválido/)).toBeVisible();
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(30000);
});
test('E2E-19 persistência real', async ({ page: p }) => {
  await despesa(p, 'Mercado teste', '300,00');
  await p.reload();
  await navegar(p, 'Registros');
  await expect(p.getByText('Mercado teste', { exact: true })).toBeVisible();
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(30000);
});
test('E2E-20 offline real', async ({ page: p, context }) => {
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await expect
    .poll(() => p.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await p.reload();
  await despesa(p, 'Offline teste', '100,00');
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(10000);
  await p.reload();
  await navegar(p, 'Registros');
  await expect(p.getByText('Offline teste', { exact: true })).toBeVisible();
});
test('E2E-21 instalação e atualização SW', async ({ page: p }) => {
  await p.evaluate(() => navigator.serviceWorker.ready);
  const sw = await p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    await r?.update();
    return { active: r?.active?.state, caches: (await caches.keys()).length };
  });
  expect(sw.active).toBe('activated');
  expect(sw.caches).toBeGreaterThan(0);
});
test('E2E-22 concorrência abas', async ({ page: p, context }) => {
  const second = await context.newPage();
  await montarAppDist(second);
  await Promise.all([despesa(p, 'Aba A', '100,00'), despesa(second, 'Aba B', '200,00')]);
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(30000);
  await second.close();
});
test('E2E-23 temas', async ({ page: p }) => {
  await navegar(p, 'Configurações');
  await p.getByRole('radio', { name: 'Escuro' }).click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
  await p.getByRole('radio', { name: 'Claro' }).click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'light');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.getByRole('radio', { name: 'Automático' }).click();
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark');
});
test('E2E-24 matriz responsiva', async ({ page: p }) => {
  for (const w of [320, 360, 390, 412, 768, 1024, 1366, 1920]) {
    await p.setViewportSize({ width: w, height: 800 });
    for (const n of ['Início', 'Registros', 'Cartões', 'Investimentos', 'Estatística']) {
      const nav =
        w < 768
          ? p.getByRole('navigation', { name: 'Navegação inferior' })
          : p.locator('aside');
      await nav.getByRole('button', { name: n, exact: true }).click();
      await expect(p.locator('h1')).toHaveText(n);
      expect(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
      ).toBe(true);
    }
  }
});
test('E2E-25 consistência patrimônio entre módulos', async ({ page: p }) => {
  await aporte(p);
  await navegar(p, 'Início');
  await expect(
    p.getByText('Patrimônio acumulado', { exact: true }).locator('../..')
  ).toContainText(/1\.000,00/);
});
test('E2E-26 recorrências', async ({ page: p }) => {
  await navegar(p, 'Registros');
  await p.getByRole('button', { name: 'Nova recorrência' }).click();
  const f = p.locator('form').filter({ hasText: 'Salvar recorrência' });
  await f.getByLabel('Descrição').fill('Aluguel teste');
  await f.getByLabel('Valor (R$)').fill('1000,00');
  await f.getByRole('button', { name: 'Salvar recorrência' }).click();
  await p.getByRole('button', { name: 'Gerar ocorrências do mês' }).click();
  await expect.poll(() => ler(p, 'despesas')).toHaveLength(1);
  await p.getByRole('button', { name: 'Gerar ocorrências do mês' }).click();
  expect(await ler(p, 'despesas')).toHaveLength(1);
});
test('E2E-27 editar compra parcelada', async ({ page: p }) => {
  await compra(p);
  await navegar(p, 'Registros');
  await p.getByRole('button', { name: /Editar Compra teste/ }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel(/Valor/).fill('2400,00');
  await d.locator('button[type=submit]').click();
  await expect(d).toHaveCount(0);
  expect(await total(p, 'parcelasCartao', 'valorCentavos')).toBe(240000);
});
test('E2E-28 saldo acumulado mês seguinte', async ({ page: p }) => {
  await receita(p, 'Salário', '3000,00');
  await despesa(p, 'Mercado teste', '300,00');
  await navegar(p, 'Início');
  await expect(saldo(p)).toHaveText(/2\.400,00/);
  await p.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(saldo(p)).toHaveText(/2\.400,00/);
});

test('REG-B14 — restauração após confirmação concorrente em outra aba', async ({
  page: p,
  context,
}) => {
  await despesa(p, 'Original', '100,00');
  const buf = await baixarBackup(p);
  const segunda = await context.newPage();
  await montarAppDist(segunda);
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: buf });
  await expect(p.getByRole('button', { name: 'Restaurar atomicamente' })).toBeVisible();
  await despesa(segunda, 'Alteração concorrente', '200,00');
  await p.getByRole('button', { name: 'Restaurar atomicamente' }).click();
  await expect(p.getByText(/base foi modificada após a confirmação/i)).toBeVisible();
  expect(await total(p, 'despesas', 'valorCentavos')).toBe(30000);
  await segunda.close();
});
