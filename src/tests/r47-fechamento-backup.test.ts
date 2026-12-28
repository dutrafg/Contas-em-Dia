import { describe, expect, it } from 'vitest';
import {
  calcularFechamentoMensal,
  verificarLembreteBackup,
} from '@/domain/finance/fechamentoMensal';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';

describe('R47 — Fechamento mensal resumido e lembrete de backup', () => {
  it('calcula fechamento mensal com variação MoM sem duplicar cartão', () => {
    const agora = '2027-02-10T10:00:00.000Z';
    const fechamento = calcularFechamentoMensal({
      competencia: '2027-02',
      receitas: [
        {
          id: 'r1',
          descricao: 'Salário Jan',
          origem: 'salario',
          valorCentavos: 500000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          competencia: '2027-01',
          situacao: 'recebida',
          percentualReservaAplicado: 10,
          valorReservadoCentavos: 50000,
          criadoEm: agora,
          atualizadoEm: agora,
        },
        {
          id: 'r2',
          descricao: 'Salário Fev',
          origem: 'salario',
          valorCentavos: 550000,
          dataPrevista: '2027-02-05',
          dataRecebimento: '2027-02-05',
          competencia: '2027-02',
          situacao: 'recebida',
          percentualReservaAplicado: 10,
          valorReservadoCentavos: 55000,
          criadoEm: agora,
          atualizadoEm: agora,
        },
      ],
      despesas: [
        {
          id: 'd1',
          descricao: 'Mercado Jan',
          valorCentavos: 40000,
          categoriaId: CATEGORIA_MERCADO_ID,
          data: '2027-01-10',
          competencia: '2027-01',
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
          criadoEm: agora,
          atualizadoEm: agora,
        },
        {
          id: 'd2',
          descricao: 'Mercado Fev',
          valorCentavos: 35000,
          categoriaId: CATEGORIA_MERCADO_ID,
          data: '2027-02-10',
          competencia: '2027-02',
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
          criadoEm: agora,
          atualizadoEm: agora,
        },
      ],
      categorias: [
        {
          id: CATEGORIA_MERCADO_ID,
          nome: 'Mercado',
          icone: 'shopping-cart',
          cor: '#22c55e',
          ordem: 1,
          padrao: true,
          arquivada: false,
          subcategorias: [],
          criadoEm: agora,
          atualizadoEm: agora,
        },
      ],
      cartoes: [],
      faturas: [],
      parcelasCartao: [],
      pagamentosFatura: [],
      reservas: [],
      aportes: [],
      resgates: [],
    });

    expect(fechamento.receitasRecebidasCentavos).toBe(550000);
    expect(fechamento.despesasPagasCentavos).toBe(35000);
    expect(fechamento.gastoMercadoCentavos).toBe(35000);
    expect(fechamento.variacaoReceitasMesAnteriorCentavos).toBe(50000);
    expect(fechamento.variacaoDespesasMesAnteriorCentavos).toBe(-5000);
    expect(fechamento.porCategoria[0]?.percentual).toBe(100);
  });

  it('aciona lembrete de backup após 30 dias e respeita desativação (0 dias)', () => {
    const agora = Date.parse('2027-03-15T12:00:00.000Z');
    expect(verificarLembreteBackup(undefined, 30, 0, agora).exibir).toBe(false);
    expect(verificarLembreteBackup(undefined, 30, 5, agora).exibir).toBe(true);
    expect(verificarLembreteBackup('2027-03-01T12:00:00.000Z', 30, 5, agora).exibir).toBe(
      false
    );
    expect(verificarLembreteBackup('2027-02-10T12:00:00.000Z', 30, 5, agora).exibir).toBe(
      true
    );
    expect(verificarLembreteBackup('2027-01-01T12:00:00.000Z', 0, 5, agora).exibir).toBe(
      false
    );
  });
});
