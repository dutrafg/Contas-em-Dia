import { expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  registrarCompraCartao,
  pagarFatura,
} from '@/data/repositories/cartaoRepository';
import {
  atualizarDespesa,
  excluirDespesa,
  duplicarDespesa,
} from '@/data/repositories/despesaRepository';
import {
  gerarRecorrenciasMes,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { calcularDatasFatura } from '@/domain/finance/cartoes';
import { calcularEstatisticasMes } from '@/domain/finance/estatisticas';
it('B23: fechamento dia 31, vencimento dia 30 em mês curto e mudança de ano', () => {
  expect(calcularDatasFatura('2027-02', 31, 30)).toEqual({
    dataFechamento: '2027-02-28',
    dataVencimento: '2027-03-30',
  });
  expect(calcularDatasFatura('2027-12', 31, 1).dataVencimento).toBe('2028-01-01');
});
it('B19/B24: editar, duplicar e proteger compra vinculada e ranking', async () => {
  const db = criarBancoIsolado('r20-card');
  try {
    await inicializarBancoLocal(db);
    const c = await criarCartao(
      {
        nome: 'Teste',
        instituicao: 'Banco',
        limiteBancarioCentavos: 999999,
        limitePessoalCentavos: 100000,
        diaFechamento: 31,
        diaVencimento: 5,
        cor: '#fff',
      },
      db
    );
    const { compra, parcelas } = await registrarCompraCartao(
      {
        cartaoId: c.id,
        descricao: 'Compra',
        valorTotalCentavos: 120000,
        quantidadeParcelas: 12,
        dataCompra: '2027-01-05',
        categoriaId: 'cat-mercado',
      },
      db
    );
    const d = (await db.despesas.toArray())[0]!;
    await atualizarDespesa({ ...d, valorCentavos: 240000 }, db);
    expect((await db.comprasCartao.get(compra.id))?.valorTotalCentavos).toBe(240000);
    expect(
      (await db.parcelasCartao.toArray()).reduce((s, p) => s + p.valorCentavos, 0)
    ).toBe(240000);
    const stats = calcularEstatisticasMes(
      '2027-01',
      [],
      await db.despesas.toArray(),
      await db.categorias.toArray(),
      await db.parcelasCartao.toArray(),
      [],
      { comprasCartao: await db.comprasCartao.toArray() }
    );
    expect(stats.maioresDespesas[0]?.valorCentavos).toBe(20000);
    await duplicarDespesa(d.id, db);
    expect(await db.comprasCartao.count()).toBe(2);
    await pagarFatura(parcelas[0]!.faturaId, 20000, '2027-01-31', 'pix', db);
    await expect(excluirDespesa(d.id, db)).rejects.toThrow(/pagamento/);
    expect(await db.pagamentosFatura.count()).toBe(1);
  } finally {
    await db.delete();
  }
});
it('B28: recorrência não duplica, não recria excluída, gera próximo mês e encerra', async () => {
  const db = criarBancoIsolado('r20-rec');
  try {
    await inicializarBancoLocal(db);
    const r = await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Aluguel',
        valorCentavos: 100000,
        diaMes: 31,
        ativa: true,
        inicioCompetencia: '2027-02',
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      undefined,
      db
    );
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(1);
    expect((await db.despesas.toArray())[0]?.data).toBe('2027-02-28');
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(0);
    await excluirDespesa(`${r.id}-2027-02`, db);
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(0);
    expect(await gerarRecorrenciasMes('2027-03', db)).toBe(1);
    await salvarRecorrencia({ ...r, ativa: false }, r.id, db);
    expect(await gerarRecorrenciasMes('2027-04', db)).toBe(0);
  } finally {
    await db.delete();
  }
});

it('B09 — parcela deslocada por fatura paga não colapsa as próximas parcelas no mesmo mês', async () => {
  const db = criarBancoIsolado('r20-roll');
  try {
    await inicializarBancoLocal(db);
    const c = await criarCartao(
      {
        nome: 'Teste',
        instituicao: 'Banco',
        limiteBancarioCentavos: 999999,
        limitePessoalCentavos: 100000,
        diaFechamento: 31,
        diaVencimento: 5,
        cor: '#fff',
      },
      db
    );
    const a = await registrarCompraCartao(
      {
        cartaoId: c.id,
        descricao: 'Primeira',
        valorTotalCentavos: 10000,
        quantidadeParcelas: 1,
        dataCompra: '2027-01-05',
        categoriaId: 'cat-mercado',
      },
      db
    );
    await pagarFatura(a.parcelas[0]!.faturaId, 10000, '2027-02-05', 'pix', db);
    const b = await registrarCompraCartao(
      {
        cartaoId: c.id,
        descricao: 'Nova',
        valorTotalCentavos: 30000,
        quantidadeParcelas: 3,
        dataCompra: '2027-01-10',
        categoriaId: 'cat-mercado',
      },
      db
    );
    expect(b.parcelas.map((p) => p.competencia)).toEqual([
      '2027-02',
      '2027-03',
      '2027-04',
    ]);
  } finally {
    await db.delete();
  }
});
