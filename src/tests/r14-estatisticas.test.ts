import { describe, expect, it } from 'vitest';
import { calcularEstatisticasMes } from '@/domain/finance/estatisticas';
import { calcularAnaliseMercado, obterDiasNoMes } from '@/domain/finance/mercado';
import type {
  Categoria,
  CompraCartao,
  Despesa,
  PagamentoFatura,
  ParcelaCartao,
  Receita,
} from '@/domain/types/finance';

const CATEGORIAS: Categoria[] = [
  {
    id: 'cat-mercado',
    nome: 'Mercado',
    subcategorias: [],
    icone: 'shopping-cart',
    cor: '#10b981',
    ordem: 1,
    arquivada: false,
    padrao: true,
    criadoEm: '2027-01-01T00:00:00.000Z',
    atualizadoEm: '2027-01-01T00:00:00.000Z',
  },
  {
    id: 'cat-tecnologia',
    nome: 'Tecnologia',
    subcategorias: [],
    icone: 'laptop',
    cor: '#2563eb',
    ordem: 2,
    arquivada: false,
    padrao: false,
    criadoEm: '2027-01-01T00:00:00.000Z',
    atualizadoEm: '2027-01-01T00:00:00.000Z',
  },
];

describe('R14 — Estatísticas, gráficos e projeções (B10, B11)', () => {
  it('B10: exclui despesas previstas das estatísticas realizadas e da análise de mercado', () => {
    const receitas: Receita[] = [
      {
        id: 'rec-1',
        descricao: 'Salário',
        origem: 'salario',
        valorCentavos: 500_000,
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        competencia: '2027-01',
        situacao: 'recebida',
        percentualReservaAplicado: 15,
        valorReservadoCentavos: 75_000,
        criadoEm: '2027-01-05T00:00:00.000Z',
        atualizadoEm: '2027-01-05T00:00:00.000Z',
      },
    ];

    const despesas: Despesa[] = [
      {
        id: 'd-real-1',
        descricao: 'Supermercado A',
        valorCentavos: 40_000,
        categoriaId: 'cat-mercado',
        data: '2027-01-06',
        competencia: '2027-01',
        formaPagamento: 'pix',
        estabelecimento: 'Mercado A',
        tipo: 'variavel',
        situacao: 'realizada',
        criadoEm: '2027-01-06T00:00:00.000Z',
        atualizadoEm: '2027-01-06T00:00:00.000Z',
      },
      {
        id: 'd-prev-1',
        descricao: 'Compra futura prevista',
        valorCentavos: 120_000,
        categoriaId: 'cat-mercado',
        data: '2027-01-25',
        competencia: '2027-01',
        formaPagamento: 'boleto',
        estabelecimento: 'Mercado B',
        tipo: 'fixa',
        situacao: 'prevista',
        criadoEm: '2027-01-06T00:00:00.000Z',
        atualizadoEm: '2027-01-06T00:00:00.000Z',
      },
    ];

    const stats = calcularEstatisticasMes('2027-01', receitas, despesas, CATEGORIAS, [], []);
    expect(stats.totalDespesasRealizadasCentavos).toBe(40_000);
    expect(stats.totalDespesasPrevistasCentavos).toBe(120_000);
    expect(stats.fixasCentavos).toBe(0);
    expect(stats.variaveisCentavos).toBe(40_000);
    expect(stats.porCategoria).toHaveLength(1);
    expect(stats.porCategoria[0]?.totalCentavos).toBe(40_000);

    const janSerie = stats.serie6Meses.find((s) => s.competencia === '2027-01')!;
    expect(janSerie.despesasCentavos).toBe(40_000);
    expect(janSerie.despesasPrevistasCentavos).toBe(120_000);
    expect(janSerie.mercadoCentavos).toBe(40_000);

    // Mercado também ignora despesas previstas
    const mercado = calcularAnaliseMercado(despesas, 100_000, '2027-01', 15);
    expect(mercado.avaliacao.gastoCentavos).toBe(40_000);
    expect(mercado.quantidadeCompras).toBe(1);
  });

  it('B11: separa claramente data_compra, competencia_mensal e fluxo_caixa para compra de R$ 1.200 em 12x', () => {
    const compra: CompraCartao = {
      id: 'comp-1',
      cartaoId: 'card-1',
      descricao: 'Monitor 4K',
      valorTotalCentavos: 120_000,
      quantidadeParcelas: 12,
      dataCompra: '2027-01-10',
      categoriaId: 'cat-tecnologia',
      estabelecimento: 'Loja Tech',
      estornada: false,
      criadoEm: '2027-01-10T00:00:00.000Z',
      atualizadoEm: '2027-01-10T00:00:00.000Z',
    };

    const parcelas: ParcelaCartao[] = Array.from({ length: 12 }, (_, idx) => {
      const mes = String(idx + 1).padStart(2, '0');
      const comp = `2027-${mes}`;
      return {
        id: `parc-${idx + 1}`,
        compraCartaoId: compra.id,
        cartaoId: 'card-1',
        faturaId: `fat-${comp}`,
        numeroParcela: idx + 1,
        totalParcelas: 12,
        valorCentavos: 10_000, // R$ 100,00/mês
        competencia: comp,
        antecipada: false,
        estornada: false,
        criadoEm: '2027-01-10T00:00:00.000Z',
        atualizadoEm: '2027-01-10T00:00:00.000Z',
      };
    });

    // Pagamento da fatura de janeiro ocorre em 2027-02-05
    const pagamentos: PagamentoFatura[] = [
      {
        id: 'pg-1',
        faturaId: 'fat-2027-01',
        cartaoId: 'card-1',
        dataPagamento: '2027-02-05',
        valorCentavos: 10_000,
        formaPagamento: 'pix',
        criadoEm: '2027-02-05T00:00:00.000Z',
      },
    ];

    // 1) Visão data_compra em janeiro/2027: R$ 1.200,00 integral; em fevereiro/2027: R$ 0,00
    const porDataJan = calcularEstatisticasMes('2027-01', [], [], CATEGORIAS, parcelas, [], {
      visao: 'data_compra',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    const porDataFev = calcularEstatisticasMes('2027-02', [], [], CATEGORIAS, parcelas, [], {
      visao: 'data_compra',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    expect(porDataJan.totalDespesasRealizadasCentavos).toBe(120_000);
    expect(porDataFev.totalDespesasRealizadasCentavos).toBe(0);

    // 2) Visão competencia_mensal: R$ 100,00 em janeiro e R$ 100,00 em fevereiro
    const porCompJan = calcularEstatisticasMes('2027-01', [], [], CATEGORIAS, parcelas, [], {
      visao: 'competencia_mensal',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    const porCompFev = calcularEstatisticasMes('2027-02', [], [], CATEGORIAS, parcelas, [], {
      visao: 'competencia_mensal',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    expect(porCompJan.totalDespesasRealizadasCentavos).toBe(10_000);
    expect(porCompFev.totalDespesasRealizadasCentavos).toBe(10_000);

    // 3) Visão fluxo_caixa: R$ 0,00 em janeiro (fatura ainda não paga) e R$ 100,00 em fevereiro (data do pagamento)
    const porCaixaJan = calcularEstatisticasMes('2027-01', [], [], CATEGORIAS, parcelas, [], {
      visao: 'fluxo_caixa',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    const porCaixaFev = calcularEstatisticasMes('2027-02', [], [], CATEGORIAS, parcelas, [], {
      visao: 'fluxo_caixa',
      comprasCartao: [compra],
      pagamentosFatura: pagamentos,
    });
    expect(porCaixaJan.totalDespesasRealizadasCentavos).toBe(0);
    expect(porCaixaFev.totalDespesasRealizadasCentavos).toBe(10_000);
  });

  it('Projeções de mercado e calendário: sem NaN/Infinity em mês vazio, dia 1, último dia, fev comum/bissexto e limite 0', () => {
    expect(obterDiasNoMes('2027-02')).toBe(28);
    expect(obterDiasNoMes('2028-02')).toBe(29);

    // Mês vazio, dia 1, limite 0 (desativado)
    const vazio = calcularAnaliseMercado([], 0, '2027-02', 1);
    expect(Number.isFinite(vazio.mediaPorCompraCentavos)).toBe(true);
    expect(vazio.projecaoFechamentoCentavos).toBeNull();
    expect(vazio.disponivelPorDiaRestanteCentavos).toBe(0);
    expect(vazio.disponivelPorSemanaRestanteCentavos).toBe(0);

    // Último dia de fevereiro bissexto com 2 compras realizadas
    const duasCompras: Despesa[] = [
      {
        id: 'm1',
        descricao: 'Mercado 1',
        valorCentavos: 29_000,
        categoriaId: 'cat-mercado',
        data: '2028-02-05',
        competencia: '2028-02',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
        criadoEm: '2028-02-05T00:00:00.000Z',
        atualizadoEm: '2028-02-05T00:00:00.000Z',
      },
      {
        id: 'm2',
        descricao: 'Mercado 2',
        valorCentavos: 29_000,
        categoriaId: 'cat-mercado',
        data: '2028-02-20',
        competencia: '2028-02',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
        criadoEm: '2028-02-20T00:00:00.000Z',
        atualizadoEm: '2028-02-20T00:00:00.000Z',
      },
    ];
    const fimFev = calcularAnaliseMercado(duasCompras, 100_000, '2028-02', 29);
    expect(fimFev.projecaoFechamentoCentavos).toBe(58_000);
    expect(fimFev.disponivelPorDiaRestanteCentavos).toBe(42_000);
  });
});
