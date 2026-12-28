import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarReceita } from '@/data/repositories/receitaRepository';
import {
  criarCartao,
  registrarCompraCartao,
  estornarParcialCompraCartao,
} from '@/data/repositories/cartaoRepository';
import { definirOrcamentoMensal } from '@/data/repositories/despesaRepository';
import { calcularResumoCartao } from '@/domain/finance/cartoes';
import { avaliarLimite } from '@/domain/finance/limites';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { calcularSaldoAte } from '@/domain/finance/saldo';

describe('R31 — Mercado, cartão e controle do orçamento (B10/B11/B17/B18/B24/B25)', () => {
  it('aplica limite global R$ 80 sobre limite pessoal individual R$ 2.000 e bancário R$ 5.000 sem duplicar mercado no caixa', async () => {
    const database = criarBancoIsolado(`r31-limites-${Date.now()}`);
    await inicializarBancoLocal(database);

    // Receita de salário R$ 3.000 (reserva 10% = R$ 300; livre = R$ 2.700)
    await criarReceita(
      {
        descricao: 'Salário Jan',
        valorCentavos: 300000,
        origem: 'salario',
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        situacao: 'recebida',
      },
      database
    );

    const cartao = await criarCartao(
      {
        nome: 'Inter Black',
        instituicao: 'Banco Inter',
        cor: '#ea580c',
        limiteBancarioCentavos: 500000, // R$ 5.000
        limitePessoalCentavos: 200000, // R$ 2.000
        diaFechamento: 20,
        diaVencimento: 28,
      },
      database
    );

    // Teto global de cartões R$ 80 e mercado R$ 100 em Jan/2027
    await definirOrcamentoMensal('2027-01', 'cartoes_total', 8000, undefined, database);
    await definirOrcamentoMensal('2027-01', 'mercado', 10000, undefined, database);

    // Compra de mercado no cartão: R$ 120,00 (excede teto global R$ 80 e mercado R$ 100)
    const { compra } = await registrarCompraCartao(
      {
        cartaoId: cartao.id,
        descricao: 'Supermercado Central',
        categoriaId: CATEGORIA_MERCADO_ID,
        valorTotalCentavos: 12000,
        dataCompra: '2027-01-10',
        quantidadeParcelas: 1,
      },
      database
    );

    const [despesas, faturas, parcelas, pagamentos, orcamentos, receitas, reservas, aportes, resgates] =
      await Promise.all([
        database.despesas.toArray(),
        database.faturas.toArray(),
        database.parcelasCartao.toArray(),
        database.pagamentosFatura.toArray(),
        database.orcamentos.toArray(),
        database.receitas.toArray(),
        database.reservas.toArray(),
        database.aportes.toArray(),
        database.resgates.toArray(),
      ]);

    // 1) Mercado conta a compra feita no cartão e sinaliza excedente de R$ 20,00 (120%)
    const analiseMercado = calcularAnaliseMercado(
      despesas.filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID),
      10000,
      '2027-01',
      15
    );
    expect(analiseMercado.avaliacao.gastoCentavos).toBe(12000);
    expect(analiseMercado.avaliacao.estado).toBe('excedido');
    expect(analiseMercado.avaliacao.restanteCentavos).toBe(-2000);

    // 2) Teto global R$ 80 prevalece sobre individual R$ 2.000 e bancário R$ 5.000
    const resumoCartao = calcularResumoCartao(cartao, faturas, parcelas, pagamentos, '2027-01');
    const limiteGlobal =
      orcamentos.find((o) => o.competencia === '2027-01' && o.escopo === 'cartoes_total')
        ?.limiteCentavos ?? cartao.limitePessoalCentavos;
    const avalCartao = avaliarLimite(resumoCartao.faturaAtualCentavos, limiteGlobal);
    expect(limiteGlobal).toBe(8000);
    expect(avalCartao.estado).toBe('excedido');
    expect(avalCartao.percentual).toBe(150);

    // 3) Caixa efetivo NÃO duplica compra no cartão antes do pagamento da fatura
    // e reserva obrigatória de R$ 300 permanece protegida fora do saldo livre
    const saldo = calcularSaldoAte(
      { receitas, despesas, reservas, aportes, resgates, pagamentosFatura: pagamentos },
      '2027-01-15'
    );
    expect(saldo.saldoEfetivoCentavos).toBe(300000);
    expect(saldo.reservaPendenteCentavos).toBe(30000);
    expect(saldo.saldoLivreCentavos).toBe(270000);

    // 4) Estorno parcial de R$ 40 reduz mercado para R$ 80 (dentro do limite de R$ 100)
    await estornarParcialCompraCartao(compra.id, 4000, database);
    const despesasPosEstorno = await database.despesas.toArray();
    const analisePosEstorno = calcularAnaliseMercado(
      despesasPosEstorno.filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID),
      10000,
      '2027-01',
      15
    );
    expect(analisePosEstorno.avaliacao.gastoCentavos).toBe(8000);
    expect(analisePosEstorno.avaliacao.estado).toBe('atencao');

    // 5) Limite zero retorna sem_limite sem divisão por zero
    expect(avaliarLimite(5000, 0).estado).toBe('sem_limite');

    await database.delete();
  });
});
