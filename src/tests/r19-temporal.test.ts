import { describe, expect, it } from 'vitest';
import { referenciaCompetencia, diaDecorridoCompetencia } from '@/domain/finance/date';
import { calcularSaldoAte } from '@/domain/finance/saldo';
import { calcularProjecaoMensal } from '@/domain/finance/projecoes';
import type {
  Receita,
  Despesa,
  Reserva,
  Aporte,
  Resgate,
  PagamentoFatura,
} from '@/domain/types/finance';

describe('R19 — corte temporal e fluxo de caixa', () => {
  it('referência atual, encerrada, futura e bissexta', () => {
    expect(referenciaCompetencia('2027-01', '2027-01-26')).toBe('2027-01-26');
    expect(referenciaCompetencia('2028-02', '2028-03-01')).toBe('2028-02-29');
    expect(diaDecorridoCompetencia('2027-02', '2027-01-26')).toBe(0);
  });
  const base = {
    receitas: [
      {
        id: 'sal',
        situacao: 'recebida',
        dataRecebimento: '2027-01-05',
        valorCentavos: 300000,
      },
      {
        id: 'per',
        situacao: 'recebida',
        dataRecebimento: '2027-01-06',
        valorCentavos: 100000,
      },
      {
        id: 'futura',
        situacao: 'recebida',
        dataRecebimento: '2027-02-01',
        valorCentavos: 400000,
      },
    ] as Receita[],
    despesas: [
      { situacao: 'realizada', data: '2027-01-10', valorCentavos: 150000 },
    ] as Despesa[],
    reservas: [
      { receitaId: 'sal', valorObrigatorioCentavos: 30000 },
      { receitaId: 'per', valorObrigatorioCentavos: 30000 },
    ] as Reserva[],
    aportes: [{ data: '2027-01-20', valorCentavos: 60000 }] as Aporte[],
    resgates: [] as Resgate[],
    pagamentosFatura: [] as PagamentoFatura[],
  };
  it('não desconta aporte e reserva duas vezes; não inclui futuro', () => {
    expect(calcularSaldoAte(base, '2027-01-15')).toEqual({
      saldoEfetivoCentavos: 250000,
      reservaPendenteCentavos: 60000,
      saldoLivreCentavos: 190000,
    });
    expect(calcularSaldoAte(base, '2027-01-20')).toEqual({
      saldoEfetivoCentavos: 190000,
      reservaPendenteCentavos: 0,
      saldoLivreCentavos: 190000,
    });
  });
  it('acumula caixa e só subtrai fatura paga, não a compra vinculada', () => {
    const b = {
      ...base,
      despesas: [
        ...base.despesas,
        {
          situacao: 'realizada',
          data: '2027-01-07',
          valorCentavos: 10000,
          compraCartaoId: 'x',
        } as Despesa,
      ],
      pagamentosFatura: [
        { dataPagamento: '2027-01-21', valorCentavos: 5000 },
      ] as PagamentoFatura[],
      resgates: [{ data: '2027-01-22', valorLiquidoCentavos: 20000 }] as Resgate[],
    };
    expect(calcularSaldoAte(b, '2027-01-31').saldoLivreCentavos).toBe(205000);
  });
  it('projeção de 600 reais no dia 26 de janeiro', () => {
    expect(
      calcularProjecaoMensal({
        competencia: '2027-01',
        diaReferencia: 26,
        receitasConfirmadasCentavos: 0,
        receitasPrevistasPendentesCentavos: 0,
        reservasObrigatoriasCentavos: 0,
        despesasRealizadasCentavos: 60000,
        despesasPrevistasPendentesCentavos: 0,
        despesasVariaveisRealizadasCentavos: 60000,
        quantidadeDespesasVariaveisRealizadas: 2,
        despesasVariaveisPrevistasCentavos: 0,
      }).projecaoFechamentoDespesasCentavos
    ).toBe(71538);
  });
});

it('B17 — compromissos vencidos, pago parcial e compra futura não duplicam caixa', async () => {
  const { calcularCompromissosAte } = await import('@/domain/finance/saldo');
  const b = {
    receitas: [],
    reservas: [],
    aportes: [],
    resgates: [],
    despesas: [
      {
        competencia: '2027-01',
        situacao: 'prevista',
        data: '2027-01-28',
        valorCentavos: 5000,
      },
    ] as Despesa[],
    comprasCartao: [
      { id: 'c', dataCompra: '2027-02-05' },
      { id: 'futura', dataCompra: '2027-02-28' },
    ] as import('@/domain/types/finance').CompraCartao[],
    parcelasCartao: [
      { compraCartaoId: 'c', faturaId: 'fat', valorCentavos: 10000 },
      { compraCartaoId: 'futura', faturaId: 'fat', valorCentavos: 70000 },
    ] as import('@/domain/types/finance').ParcelaCartao[],
    faturas: [
      { id: 'fat', dataVencimento: '2027-02-25' },
    ] as import('@/domain/types/finance').Fatura[],
    pagamentosFatura: [
      { faturaId: 'fat', dataPagamento: '2027-02-21', valorCentavos: 4000 },
    ] as PagamentoFatura[],
  };
  expect(calcularCompromissosAte(b, '2027-02', '2027-02-26')).toEqual({
    despesasPendentesCentavos: 5000,
    faturasPendentesCentavos: 6000,
    totalCentavos: 11000,
  });
});
