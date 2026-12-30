import { afterEach, describe, expect, it } from 'vitest';
import { criarBancoIsolado, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  anteciparParcelasParaCompetencia,
  criarCartao,
  editarCompraCartao,
  estornarCompraCartao,
  estornarParcialCompraCartao,
  excluirCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  calcularCompetenciaPrimeiraParcela,
  calcularDatasFatura,
  gerarPlanoParcelas,
} from '@/domain/finance/cartoes';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';

const bancos: ContasDatabase[] = [];

function criarDb(nome: string): ContasDatabase {
  const b = criarBancoIsolado(
    `r12_${nome}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  bancos.push(b);
  return b;
}

afterEach(async () => {
  while (bancos.length > 0) {
    const b = bancos.pop();
    if (b) await b.delete();
  }
});

describe('R12 — Cartões, faturas e parcelamentos (B05, B06, B07, B08, B09)', () => {
  it('B05 & B06: dias 1..31, fevereiro comum/bissexto, dezembro->janeiro e vencimento nunca anterior ao fechamento', () => {
    // Fechamento 31 em fevereiro comum (2027) e bissexto (2028), preservando dia 31 em março
    expect(calcularDatasFatura('2027-02', 31, 31)).toEqual({
      dataFechamento: '2027-02-28',
      dataVencimento: '2027-02-28',
    });
    expect(calcularDatasFatura('2028-02', 31, 31)).toEqual({
      dataFechamento: '2028-02-29',
      dataVencimento: '2028-02-29',
    });
    expect(calcularDatasFatura('2027-03', 31, 31)).toEqual({
      dataFechamento: '2027-03-31',
      dataVencimento: '2027-03-31',
    });

    // Vencimento dia 5 com fechamento dia 25 deve rolar para o mês seguinte (inclusive dez -> jan)
    const dez = calcularDatasFatura('2027-12', 25, 5);
    expect(dez.dataFechamento).toBe('2027-12-25');
    expect(dez.dataVencimento).toBe('2028-01-05');
    expect(dez.dataVencimento >= dez.dataFechamento).toBe(true);

    // Compra no dia do fechamento vs após fechamento
    expect(calcularCompetenciaPrimeiraParcela('2027-02-28', 31)).toBe('2027-02');
    expect(calcularCompetenciaPrimeiraParcela('2027-01-31', 31)).toBe('2027-01');
    expect(calcularCompetenciaPrimeiraParcela('2027-01-26', 25)).toBe('2027-02');

    // Parcelamento em 24 meses com arredondamento exato
    const p24 = gerarPlanoParcelas(100000, 24, '2027-01-10', 15);
    expect(p24).toHaveLength(24);
    expect(p24.reduce((acc, p) => acc + p.valorCentavos, 0)).toBe(100000);
  });

  it('B07: bloqueia pagamento excedente acidental, preserva parciais e registra crédito excedente quando explícito', async () => {
    const db = criarDb('b07');
    await inicializarBancoLocal(db);

    const card = await criarCartao(
      {
        nome: 'Inter 31',
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 500000,
        limitePessoalCentavos: 200000,
        diaFechamento: 25,
        diaVencimento: 5,
        cor: '#ea580c',
      },
      db
    );
    expect(card.diaFechamento).toBe(25);

    const { parcelas } = await registrarCompraCartao(
      {
        cartaoId: card.id,
        descricao: 'Supermercado',
        valorTotalCentavos: 50000,
        quantidadeParcelas: 1,
        dataCompra: '2027-01-10',
        categoriaId: CATEGORIA_MERCADO_ID,
      },
      db
    );
    const faturaId = parcelas[0]!.faturaId;

    // Pagamento parcial
    const fatParcial = await pagarFatura(faturaId, 20000, '2027-02-01', 'pix', db);
    expect(fatParcial.situacao).toBe('parcial');

    // Pagamento excedente acidental bloqueado
    await expect(pagarFatura(faturaId, 40000, '2027-02-05', 'pix', db)).rejects.toThrow(
      /superior ao saldo devido/i
    );

    // Pagamento excedente explícito registra crédito separado
    const fatExcedente = await pagarFatura(faturaId, 35000, '2027-02-05', 'pix', db, {
      permitirExcedente: true,
    });
    expect(fatExcedente.situacao).toBe('paga');
    expect(fatExcedente.creditoExcedenteCentavos).toBe(5000);
    // Pagamento da fatura nunca duplica despesa de consumo
    expect(await db.despesas.count()).toBe(1);
  });

  it('B08 & B09: estorno total/parcial, edição, exclusão, antecipação e proteção de fatura paga', async () => {
    const db = criarDb('b08_b09');
    await inicializarBancoLocal(db);

    const card = await criarCartao(
      {
        nome: 'Inter Gold',
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 500000,
        limitePessoalCentavos: 200000,
        diaFechamento: 31,
        diaVencimento: 10,
        cor: '#ea580c',
      },
      db
    );
    expect(card.diaFechamento).toBe(31);

    const { compra: c1, parcelas: p1 } = await registrarCompraCartao(
      {
        cartaoId: card.id,
        descricao: 'Compra 1',
        valorTotalCentavos: 30000,
        quantidadeParcelas: 3,
        dataCompra: '2027-01-10',
        categoriaId: 'cat-compras',
      },
      db
    );

    // Paga integralmente fatura 2027-01
    await pagarFatura(p1[0]!.faturaId, 10000, '2027-02-10', 'pix', db);
    expect((await db.faturas.get(p1[0]!.faturaId))?.situacao).toBe('paga');

    // Compra após o fechamento pertence à competência seguinte; preserva compra paga anterior.
    const { compra: c2, parcelas: p2 } = await registrarCompraCartao(
      {
        cartaoId: card.id,
        descricao: 'Compra após fechamento',
        valorTotalCentavos: 12000,
        quantidadeParcelas: 1,
        dataCompra: '2027-02-01',
        categoriaId: 'cat-compras',
      },
      db
    );
    expect(p2[0]?.competencia).toBe('2027-02');
    expect((await db.faturas.get(p1[0]!.faturaId))?.situacao).toBe('paga');

    // Estorno parcial de R$ 50 na compra c1 (abate última parcela primeiro e preserva histórico)
    await estornarParcialCompraCartao(c1.id, 5000, db);
    const c1Pos = await db.comprasCartao.get(c1.id);
    expect(c1Pos?.valorEstornadoCentavos).toBe(5000);
    expect(c1Pos?.estornada).toBe(false);

    // Antecipação de parcelas futuras de c1 para 2027-02
    await anteciparParcelasParaCompetencia(c1.id, '2027-02', db);
    const parcsC1 = await db.parcelasCartao
      .where('compraCartaoId')
      .equals(c1.id)
      .toArray();
    expect(parcsC1.some((p) => p.antecipada)).toBe(true);

    // Edição e exclusão de c2 recalculam fatura 2027-02
    await editarCompraCartao(c2.id, { valorTotalCentavos: 15000 }, db);
    expect((await db.comprasCartao.get(c2.id))?.valorTotalCentavos).toBe(15000);
    await excluirCompraCartao(c2.id, db);
    expect(await db.comprasCartao.get(c2.id)).toBeUndefined();

    // Estorno total de c1 recalcula faturas afetadas
    await estornarCompraCartao(c1.id, db);
    expect((await db.comprasCartao.get(c1.id))?.estornada).toBe(true);
    expect(await db.despesas.count()).toBe(0);
  });
});
