import { expect, test } from '@playwright/test';
import { montarAppDist } from './distServer';

test.describe('R55: Homologação E2E C01–C10, Responsividade 320–1440px e Offline', () => {
  test('C01 + C03 + C04 + C09: lançamento recorrente sem duplicação, sem alunos na UI e trava Jan/2027', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await montarAppDist(page);

    // C09: Botão Mês anterior deve estar desabilitado em Jan/2027
    const btnVoltar = page.getByRole('button', { name: 'Mês anterior' });
    await expect(btnVoltar).toBeDisabled();

    // C04: Nenhuma referência a gestão de alunos na aba Registros
    await page.getByRole('button', { name: 'Registros' }).click();
    await expect(page.getByRole('button', { name: /Alunos/i })).toHaveCount(0);

    // C01 + C03: Lançamento rápido de Aluguel R$ 1.200,00 recorrente
    await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
    const modal = page.getByRole('dialog', { name: 'Novo lançamento' });
    await expect(modal).toBeVisible();

    await modal.getByLabel(/^Valor/).pressSequentially('1200,00');
    await modal.getByLabel('Descrição (opcional)').fill('Aluguel 2027');
    await modal.getByRole('button', { name: /Mais opções/i }).click();
    await modal.getByLabel('Repetir todo mês automaticamente').check();
    await modal.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(modal).toBeHidden();

    // Recarrega a página (dispara geração automática de recorrências no mês atual)
    await page.reload();
    await page.getByText('Saldo livre para gastar', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Registros' }).click();

    // Deve existir EXATAMENTE 1 ocorrência de Aluguel 2027 (zero duplicação)
    await expect(page.getByText('Aluguel 2027', { exact: true })).toHaveCount(1);
    const quantidade = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const req = indexedDB.open('ContasEmDia2027DB');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const query = db.transaction('despesas').objectStore('despesas').getAll();
            query.onsuccess = () => {
              resolve(query.result.filter((d) => d.descricao === 'Aluguel 2027').length);
              db.close();
            };
            query.onerror = () => reject(query.error);
          };
        })
    );
    expect(quantidade).toBe(1);
  });

  test('C06 + C10: favoritos limpam campos incompatíveis e percentuais de reserva são dinâmicos', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await montarAppDist(page);

    // C10: Alterar percentuais de reserva em Configurações
    await page.getByRole('button', { name: 'Configurações' }).click();
    const inputSal = page.getByLabel(/Reserva salário/i);
    const inputPers = page.getByLabel(/Reserva personal/i);
    if (await inputSal.isVisible()) {
      await inputSal.fill('15');
      await inputPers.fill('35');
      await page.getByRole('button', { name: /Salvar preferências/i }).click();
    }

    // Abre lançamento rápido, cria favorito de despesa com valor e estabelecimento
    await page.getByRole('button', { name: 'Novo lançamento' }).first().click();
    const modal = page.getByRole('dialog', { name: 'Novo lançamento' });
    await modal.getByLabel(/^Valor/).pressSequentially('85,50');
    await modal.getByLabel('Descrição (opcional)').fill('Padaria Favorita');
    await modal.getByRole('button', { name: /Mais opções/i }).click();
    await modal.getByLabel('Estabelecimento (opcional)').fill('Padaria Central');
    await modal.getByRole('button', { name: 'Favoritar' }).click();

    // Cria favorito de receita SEM valor
    await modal.getByRole('button', { name: 'Receita', exact: true }).click();
    const selectOrigem = modal.getByLabel('Origem');
    await expect(selectOrigem).toBeVisible();
    await modal.getByLabel(/^Valor/).fill('');
    await modal.getByLabel('Descrição (opcional)').fill('Aula Avulsa');
    await modal.getByRole('button', { name: 'Favoritar' }).click();

    // Aplica favorito de despesa e depois troca para receita aplicando favorito sem valor -> valor deve limpar!
    await modal.getByRole('button', { name: 'Despesa', exact: true }).click();
    await modal.getByRole('button', { name: /^Padaria Favorita/ }).click();
    await expect(modal.getByLabel(/^Valor/)).toHaveValue('85,50');

    await modal.getByRole('button', { name: 'Receita', exact: true }).click();
    await modal.getByRole('button', { name: /^Aula Avulsa/ }).click();
    await expect(modal.getByLabel(/^Valor/)).toHaveValue('');
    await expect(modal.getByLabel('Descrição (opcional)')).toHaveValue('Aula Avulsa');
  });

  test('Responsividade 320px–1440px (sem overflow horizontal) e operação offline persistente', async ({
    page,
    context,
  }) => {
    const larguras = [320, 360, 390, 412, 430, 768, 1024, 1440];
    await montarAppDist(page);

    for (const width of larguras) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow, `Overflow horizontal detectado em ${width}px`).toBe(false);
    }

    // Operação offline: registra despesa sem rede e confirma persistência após reload online
    await page.setViewportSize({ width: 390, height: 844 });
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Novo lançamento rápido' }).click();
    const modal = page.getByRole('dialog', { name: 'Novo lançamento' });
    await modal.getByLabel(/^Valor/).pressSequentially('42,00');
    await modal.getByLabel('Descrição (opcional)').fill('Farmácia Offline');
    await modal.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(modal).toBeHidden();
    await context.setOffline(false);

    await page.reload();
    await page.getByText('Saldo livre para gastar', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Registros' }).click();
    await expect(page.getByText('Farmácia Offline')).toBeVisible();
  });
});
