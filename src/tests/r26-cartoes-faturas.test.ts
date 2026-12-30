import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  anteciparParcelasParaCompetencia,
  criarCartao,
  estornarCompraCartao,
  estornarParcialCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  avaliarCicloESituacaoFatura,
  calcularCompetenciaPrimeiraParcela,
  calcularDatasFatura,
  calcularResumoCartao,
  recalcularEstadoFatura,
} from '@/domain/finance/cartoes';

describe('R26 — Cartões e faturas: ciclo vs pagamento, atraso, crédito e calendário (A04; B05–B09/B23)', () => {
  it('A04/B09: separa ciclo de fechamento e situação de pagamento (aberta, fechada, vencida, parcial, paga, crédito)', () => {
    const fatura = { dataFechamento: '2027-01-10', dataVencimento: '2027-01-17' };

    // Antes do fechamento, sem pagamento -> ciclo aberta, pagamento em_aberto
    const aberta = avaliarCicloESituacaoFatura(fatura, 50_000, 0, '2027-01-08');
    expect(aberta.ciclo).toBe('aberta');
    expect(aberta.situacaoPagamento).toBe('em_aberto');
    expect(aberta.emAtraso).toBe(false);
    expect(aberta.situacaoPersistida).toBe('aberta');

    // Após fechamento e antes do vencimento, sem pagamento -> ciclo fechada, persistida fechada
    const fechada = avaliarCicloESituacaoFatura(fatura, 50_000, 0, '2027-01-12');
    expect(fechada.ciclo).toBe('fechada');
    expect(fechada.situacaoPagamento).toBe('em_aberto');
    expect(fechada.emAtraso).toBe(false);
    expect(fechada.situacaoPersistida).toBe('fechada');

    // Após vencimento, sem pagamento -> ciclo fechada, vencida, emAtraso = true
    const vencida = avaliarCicloESituacaoFatura(fatura, 50_000, 0, '2027-01-20');
    expect(vencida.ciclo).toBe('fechada');
    expect(vencida.situacaoPagamento).toBe('vencida');
    expect(vencida.emAtraso).toBe(true);
    expect(vencida.situacaoPersistida).toBe('fechada');

    // Pagamento parcial antes do vencimento vs após vencimento
    const parcialEmDia = avaliarCicloESituacaoFatura(
      fatura,
      50_000,
      20_000,
      '2027-01-15'
    );
    expect(parcialEmDia.situacaoPagamento).toBe('parcial');
    expect(parcialEmDia.emAtraso).toBe(false);
    expect(parcialEmDia.saldoRestanteCentavos).toBe(30_000);

    const parcialVencida = avaliarCicloESituacaoFatura(
      fatura,
      50_000,
      20_000,
      '2027-01-20'
    );
    expect(parcialVencida.situacaoPagamento).toBe('vencida');
    expect(parcialVencida.emAtraso).toBe(true);
    expect(parcialVencida.situacaoPersistida).toBe('parcial');

    // Paga integral e paga com crédito excedente
    const paga = avaliarCicloESituacaoFatura(fatura, 50_000, 50_000, '2027-01-17');
    expect(paga.situacaoPagamento).toBe('paga');
    expect(paga.emAtraso).toBe(false);
    expect(paga.saldoRestanteCentavos).toBe(0);

    const credito = avaliarCicloESituacaoFatura(fatura, 50_000, 60_000, '2027-01-17');
    expect(credito.situacaoPagamento).toBe('credito');
    expect(credito.creditoExcedenteCentavos).toBe(10_000);
    expect(credito.situacaoPersistida).toBe('paga');

    // recalcularEstadoFatura com contexto temporal também distingue fechada sem pagamento
    expect(
      recalcularEstadoFatura(50_000, 0, {
        dataFechamento: '2027-01-10',
        dataVencimento: '2027-01-17',
        dataReferencia: '2027-01-12',
      }).situacao
    ).toBe('fechada');
  });

  it('B05/B06/B23: datas 1–31, fevereiro comum/bissexto, compra no fechamento e dia seguinte, virada de ano', () => {
    // Fechamento 31 em fev/2027 (comum) vs fev/2028 (bissexto)
    expect(calcularDatasFatura('2027-02', 31, 10)).toEqual({
      dataFechamento: '2027-02-28',
      dataVencimento: '2027-03-10',
    });
    expect(calcularDatasFatura('2028-02', 31, 10)).toEqual({
      dataFechamento: '2028-02-29',
      dataVencimento: '2028-03-10',
    });

    // Compra no dia do fechamento entra na fatura atual; dia seguinte vai para a próxima (inclusive virada de ano)
    expect(calcularCompetenciaPrimeiraParcela('2027-12-10', 10)).toBe('2027-12');
    expect(calcularCompetenciaPrimeiraParcela('2027-12-11', 10)).toBe('2028-01');
  });

  it('B07/B08/B09: crédito excedente, estorno após pagamento sem sumir e antecipação sem reabrir fatura paga', async () => {
    const db = criarBancoIsolado('r26-credito-estorno-antecipacao');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();
      const cartao = await criarCartao(
        {
          nome: 'Nubank R26',
          instituicao: 'Nu',
          limiteBancarioCentavos: 500_000,
          limitePessoalCentavos: 200_000,
          diaFechamento: 10,
          diaVencimento: 17,
          cor: '#7C3AED',
        },
        db
      );

      const { compra, parcelas } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Notebook',
          valorTotalCentavos: 90_000,
          quantidadeParcelas: 3,
          dataCompra: '2027-01-05',
          categoriaId: categorias[0]!.id,
        },
        db
      );

      // Paga fatura 2027-01 integralmente (30.000) com excedente autorizado (35.000 -> crédito 5.000)
      const fatJan = (await db.faturas.get(parcelas[0]!.faturaId))!;
      await pagarFatura(fatJan.id, 35_000, '2027-01-15', 'pix', db, {
        permitirExcedente: true,
      });

      // Estorno parcial de 10.000 (abate da 3a parcela)
      await estornarParcialCompraCartao(compra.id, 10_000, db);

      // Estorno integral posterior ao pagamento: fatura paga preserva crédito total (35.000) sem reabrir
      await estornarCompraCartao(compra.id, db);
      const fatJanDepois = (await db.faturas.get(fatJan.id))!;
      expect(fatJanDepois.situacao).toBe('paga');
      expect(fatJanDepois.creditoExcedenteCentavos).toBe(35_000);

      // Nova compra após fechamento de janeiro entra em fevereiro.
      const { compra: compra2, parcelas: parcelas2 } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Monitor',
          valorTotalCentavos: 60_000,
          quantidadeParcelas: 3,
          dataCompra: '2027-01-11',
          categoriaId: categorias[0]!.id,
        },
        db
      );
      expect(parcelas2[0]!.competencia).toBe('2027-02');

      // Antecipação de parcelas futuras para 2027-02
      await anteciparParcelasParaCompetencia(compra2.id, '2027-02', db);
      const resumoFev = calcularResumoCartao(
        cartao,
        await db.faturas.toArray(),
        await db.parcelasCartao.toArray(),
        await db.pagamentosFatura.toArray(),
        '2027-02'
      );
      expect(resumoFev.faturaAtualCentavos).toBe(60_000);
      expect(resumoFev.parcelasFuturasCentavos).toBe(0);
      expect(resumoFev.creditoAplicadoFaturaAtualCentavos).toBe(35_000);
      expect(resumoFev.creditoTotalCartaoCentavos).toBe(0);
      expect(resumoFev.saldoRestanteFaturaAtualCentavos).toBe(25_000);
      expect(resumoFev.comprometidoTotalAbertoCentavos).toBe(25_000);
    } finally {
      await db.delete();
    }
  });
});
