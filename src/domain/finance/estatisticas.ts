import {
  distribuirCreditosFaturas,
  parcelasAteReferencia,
  valorLiquidoParcela,
} from '@/domain/finance/cartoes';
import { deslocarCompetencia, obterCompetencia } from '@/domain/finance/date';
import type {
  Aporte,
  Categoria,
  Centavos,
  CompetenciaMensal,
  CompraCartao,
  DataISO,
  Despesa,
  Fatura,
  PagamentoFatura,
  ParcelaCartao,
  Receita,
} from '@/domain/types/finance';

export type VisaoFinanceira = 'competencia_mensal' | 'data_compra' | 'fluxo_caixa';

interface ItemDistribuicaoCategoria {
  categoriaId: string;
  nome: string;
  cor: string;
  totalCentavos: Centavos;
  percentual: number;
}

interface SerieMensalComparativa {
  competencia: CompetenciaMensal;
  rotulo: string;
  receitasCentavos: Centavos;
  despesasCentavos: Centavos;
  despesasPrevistasCentavos: Centavos;
  mercadoCentavos: Centavos;
  cartoesCentavos: Centavos;
  aportesCentavos: Centavos;
}

interface ItemAgendaFinanceira {
  id: string;
  titulo: string;
  data: DataISO;
  valorCentavos: Centavos;
  tipo: 'receita' | 'despesa' | 'fatura';
  status: 'pendente' | 'pago' | 'recebido' | 'atrasado' | 'previsto';
}

interface EstatisticasMes {
  visao: VisaoFinanceira;
  totalReceitasRealizadasCentavos: Centavos;
  totalDespesasRealizadasCentavos: Centavos;
  /** Compromissos futuros/previstos isolados (B10 — nunca misturados às realizadas). */
  totalDespesasPrevistasCentavos: Centavos;
  porCategoria: ItemDistribuicaoCategoria[];
  fixasCentavos: Centavos;
  variaveisCentavos: Centavos;
  maioresDespesas: Array<{ id: string; descricao: string; valorCentavos: Centavos }>;
  rankingEstabelecimentos: Array<{
    estabelecimento: string;
    totalCentavos: Centavos;
    quantidade: number;
  }>;
  taxaEfetivaEconomia: number;
  comprometimentoRenda: number;
  frequenciaCompras: number;
  serie6Meses: SerieMensalComparativa[];
}

interface LancamentoConsolidado {
  id: string;
  descricao: string;
  valorCentavos: Centavos;
  categoriaId: string;
  tipo: 'fixa' | 'variavel';
  estabelecimento?: string;
}

function coletarSaidasRealizadasPorVisao(
  visao: VisaoFinanceira,
  competencia: CompetenciaMensal,
  despesas: Despesa[],
  comprasCartao: CompraCartao[],
  parcelas: ParcelaCartao[],
  pagamentosFatura: PagamentoFatura[]
): LancamentoConsolidado[] {
  const saidas: LancamentoConsolidado[] = [];

  // Despesas diretas realizadas (exclui eventual reflexo de compra de cartão para evitar duplicidade)
  const despesasDiretasRealizadas = despesas.filter(
    (d) =>
      d.competencia === competencia && d.situacao === 'realizada' && !d.compraCartaoId
  );

  for (const d of despesasDiretasRealizadas) {
    saidas.push({
      id: d.id,
      descricao: d.descricao,
      valorCentavos: d.valorCentavos,
      categoriaId: d.categoriaId,
      tipo: d.tipo,
      estabelecimento: d.estabelecimento,
    });
  }

  const mapaCompras = new Map(comprasCartao.map((c) => [c.id, c]));

  if (visao === 'competencia_mensal') {
    // Parcelas de cartão pela competência da fatura
    for (const p of parcelas) {
      if (p.competencia !== competencia || p.estornada) continue;
      const valor = valorLiquidoParcela(p);
      if (valor <= 0) continue;
      const compra = mapaCompras.get(p.compraCartaoId);
      saidas.push({
        id: p.id,
        descricao: compra?.descricao ?? 'Parcela do cartão',
        valorCentavos: valor,
        categoriaId: compra?.categoriaId ?? 'cat-outros',
        tipo: 'variavel',
        estabelecimento: compra?.estabelecimento,
      });
    }
  } else if (visao === 'data_compra') {
    // Valor integral da compra no mês da data da compra
    for (const c of comprasCartao) {
      if (c.estornada) continue;
      if (obterCompetencia(c.dataCompra) !== competencia) continue;
      const valorLiquido = Math.max(
        0,
        c.valorTotalCentavos - (c.valorEstornadoCentavos ?? 0)
      );
      if (valorLiquido <= 0) continue;
      saidas.push({
        id: c.id,
        descricao: c.descricao,
        valorCentavos: valorLiquido,
        categoriaId: c.categoriaId,
        tipo: 'variavel',
        estabelecimento: c.estabelecimento,
      });
    }
  } else {
    // fluxo_caixa: pagamentos efetivos de fatura pela data do pagamento
    for (const pg of pagamentosFatura) {
      if (obterCompetencia(pg.dataPagamento) !== competencia) continue;
      if (pg.valorCentavos <= 0) continue;
      saidas.push({
        id: pg.id,
        descricao: 'Pagamento de fatura',
        valorCentavos: pg.valorCentavos,
        categoriaId: 'cat-fatura-cartao',
        tipo: 'variavel',
        estabelecimento: 'Pagamento de fatura',
      });
    }
  }

  return saidas;
}

/**
 * Calcula estatísticas mensais com separação rigorosa:
 * - B10: exclui despesas previstas dos totais e gráficos de despesas realizadas.
 * - B11: suporta explicitamente as 3 visões (competencia_mensal, data_compra, fluxo_caixa).
 */
export function calcularEstatisticasMes(
  competencia: CompetenciaMensal,
  receitas: Receita[],
  despesas: Despesa[],
  categorias: Categoria[],
  parcelas: ParcelaCartao[],
  aportes: Aporte[],
  opcoes?: {
    visao?: VisaoFinanceira;
    dataReferencia?: DataISO;
    comprasCartao?: CompraCartao[];
    pagamentosFatura?: PagamentoFatura[];
  }
): EstatisticasMes {
  const visao: VisaoFinanceira = opcoes?.visao ?? 'competencia_mensal';
  const ref = opcoes?.dataReferencia;
  const comprasCartao = (opcoes?.comprasCartao ?? []).filter(
    (c) => !ref || c.dataCompra <= ref
  );
  const pagamentosFatura = (opcoes?.pagamentosFatura ?? []).filter(
    (p) => !ref || p.dataPagamento <= ref
  );
  if (ref) {
    const IDs = new Set(comprasCartao.map((c) => c.id));
    receitas = receitas.map((r) =>
      r.situacao === 'recebida' && (r.dataRecebimento ?? r.dataPrevista) > ref
        ? { ...r, situacao: 'prevista' }
        : r
    );
    despesas = despesas.map((d) =>
      d.situacao === 'realizada' && d.data > ref ? { ...d, situacao: 'prevista' } : d
    );
    parcelas = parcelas.filter(
      (p) => IDs.has(p.compraCartaoId) && p.competencia <= ref.slice(0, 7)
    );
    aportes = aportes.filter((a) => a.data <= ref);
  }

  // B10: despesas diretas realizadas vs previstas separadas explicitamente
  const despesasPrevistasMes = despesas.filter(
    (d) => d.competencia === competencia && d.situacao === 'prevista' && !d.compraCartaoId
  );
  const totalDespesasPrevistasCentavos = despesasPrevistasMes.reduce(
    (acc, d) => acc + d.valorCentavos,
    0
  );

  // Receitas efetivamente recebidas (em fluxo_caixa usa competência da dataRecebimento)
  const receitasMes = receitas.filter((r) => {
    if (r.situacao !== 'recebida') return false;
    if (visao === 'fluxo_caixa') {
      return obterCompetencia(r.dataRecebimento ?? r.dataPrevista) === competencia;
    }
    return r.competencia === competencia;
  });

  const saidasRealizadas = coletarSaidasRealizadasPorVisao(
    visao,
    competencia,
    despesas,
    comprasCartao,
    parcelas,
    pagamentosFatura
  );

  const totalDespesasRealizadasCentavos = saidasRealizadas.reduce(
    (acc, s) => acc + s.valorCentavos,
    0
  );
  const totalReceitasRealizadasCentavos = receitasMes.reduce(
    (acc, r) => acc + r.valorCentavos,
    0
  );

  const mapaCategorias = new Map(categorias.map((c) => [c.id, c]));
  const totaisCat = new Map<string, Centavos>();
  let fixasCentavos = 0;
  let variaveisCentavos = 0;

  const mapaEstab = new Map<string, { totalCentavos: Centavos; quantidade: number }>();

  for (const s of saidasRealizadas) {
    totaisCat.set(s.categoriaId, (totaisCat.get(s.categoriaId) ?? 0) + s.valorCentavos);
    if (s.tipo === 'fixa') fixasCentavos += s.valorCentavos;
    else variaveisCentavos += s.valorCentavos;

    if (s.estabelecimento?.trim()) {
      const chave = s.estabelecimento.trim();
      const atual = mapaEstab.get(chave) ?? { totalCentavos: 0, quantidade: 0 };
      atual.totalCentavos += s.valorCentavos;
      atual.quantidade += 1;
      mapaEstab.set(chave, atual);
    }
  }

  const porCategoria: ItemDistribuicaoCategoria[] = Array.from(totaisCat.entries())
    .map(([categoriaId, totalCentavos]) => {
      const cat = mapaCategorias.get(categoriaId);
      const nomeFallback =
        categoriaId === 'cat-fatura-cartao' ? 'Pagamento de fatura' : 'Outros';
      return {
        categoriaId,
        nome: cat?.nome ?? nomeFallback,
        cor: cat?.cor ?? '#64748b',
        totalCentavos,
        percentual:
          totalDespesasRealizadasCentavos > 0
            ? Math.round((totalCentavos / totalDespesasRealizadasCentavos) * 1000) / 10
            : 0,
      };
    })
    .sort((a, b) => b.totalCentavos - a.totalCentavos);

  const maioresDespesas = [...saidasRealizadas]
    .sort((a, b) => b.valorCentavos - a.valorCentavos)
    .slice(0, 5);

  const rankingEstabelecimentos = Array.from(mapaEstab.entries())
    .map(([estabelecimento, dados]) => ({ estabelecimento, ...dados }))
    .sort((a, b) => b.totalCentavos - a.totalCentavos)
    .slice(0, 6);

  const comprometimentoRenda =
    totalReceitasRealizadasCentavos > 0
      ? Math.round(
          (totalDespesasRealizadasCentavos / totalReceitasRealizadasCentavos) * 1000
        ) / 10
      : 0;
  const taxaEfetivaEconomia =
    totalReceitasRealizadasCentavos > 0
      ? Math.round(
          ((totalReceitasRealizadasCentavos - totalDespesasRealizadasCentavos) /
            totalReceitasRealizadasCentavos) *
            1000
        ) / 10
      : 0;

  const serie6Meses: SerieMensalComparativa[] = [];
  for (let i = -5; i <= 0; i++) {
    const comp = deslocarCompetencia(competencia, i);
    const rec = receitas
      .filter((r) => {
        if (r.situacao !== 'recebida') return false;
        if (visao === 'fluxo_caixa') {
          return obterCompetencia(r.dataRecebimento ?? r.dataPrevista) === comp;
        }
        return r.competencia === comp;
      })
      .reduce((acc, r) => acc + r.valorCentavos, 0);

    const saidasComp = coletarSaidasRealizadasPorVisao(
      visao,
      comp,
      despesas,
      comprasCartao,
      parcelas,
      pagamentosFatura
    );
    const despRealizadas = saidasComp.reduce((acc, s) => acc + s.valorCentavos, 0);

    const despPrevistas = despesas
      .filter(
        (d) => d.competencia === comp && d.situacao === 'prevista' && !d.compraCartaoId
      )
      .reduce((acc, d) => acc + d.valorCentavos, 0);

    const merc = despesas
      .filter(
        (d) =>
          d.competencia === comp &&
          d.situacao === 'realizada' &&
          d.categoriaId === 'cat-mercado'
      )
      .reduce((acc, d) => acc + d.valorCentavos, 0);

    const cart =
      visao === 'data_compra'
        ? comprasCartao
            .filter((c) => !c.estornada && obterCompetencia(c.dataCompra) === comp)
            .reduce(
              (acc, c) =>
                acc + Math.max(0, c.valorTotalCentavos - (c.valorEstornadoCentavos ?? 0)),
              0
            )
        : visao === 'fluxo_caixa'
          ? pagamentosFatura
              .filter((pg) => obterCompetencia(pg.dataPagamento) === comp)
              .reduce((acc, pg) => acc + pg.valorCentavos, 0)
          : parcelas
              .filter((p) => !p.estornada && p.competencia === comp)
              .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);

    const ap = aportes
      .filter((a) => a.competencia === comp)
      .reduce((acc, a) => acc + a.valorCentavos, 0);

    serie6Meses.push({
      competencia: comp,
      rotulo: `${comp.slice(5, 7)}/${comp.slice(2, 4)}`,
      receitasCentavos: rec,
      despesasCentavos: despRealizadas,
      despesasPrevistasCentavos: despPrevistas,
      mercadoCentavos: merc,
      cartoesCentavos: cart,
      aportesCentavos: ap,
    });
  }

  return {
    visao,
    totalReceitasRealizadasCentavos,
    totalDespesasRealizadasCentavos,
    totalDespesasPrevistasCentavos,
    porCategoria,
    fixasCentavos,
    variaveisCentavos,
    maioresDespesas,
    rankingEstabelecimentos,
    taxaEfetivaEconomia,
    comprometimentoRenda,
    frequenciaCompras: saidasRealizadas.length,
    serie6Meses,
  };
}

export function montarAgendaMensal(
  competencia: CompetenciaMensal,
  dataHoje: DataISO,
  receitas: Receita[],
  despesas: Despesa[],
  faturas: Fatura[],
  parcelas: ParcelaCartao[],
  pagamentos?: PagamentoFatura[],
  compras?: CompraCartao[]
): ItemAgendaFinanceira[] {
  const itens: ItemAgendaFinanceira[] = [];

  for (const r of receitas.filter((x) => x.competencia === competencia)) {
    const data = r.dataRecebimento ?? r.dataPrevista;
    const status =
      r.situacao === 'recebida' && data <= dataHoje
        ? 'recebido'
        : data < dataHoje
          ? 'atrasado'
          : 'previsto';
    itens.push({
      id: `ag-rec-${r.id}`,
      titulo: r.descricao,
      data,
      valorCentavos: r.valorCentavos,
      tipo: 'receita',
      status,
    });
  }

  for (const d of despesas.filter(
    (x) => x.competencia === competencia && !x.compraCartaoId
  )) {
    const status =
      d.situacao === 'realizada' && d.data <= dataHoje
        ? 'pago'
        : d.data < dataHoje
          ? 'atrasado'
          : 'pendente';
    itens.push({
      id: `ag-desp-${d.id}`,
      titulo: d.descricao,
      data: d.data,
      valorCentavos: d.valorCentavos,
      tipo: 'despesa',
      status,
    });
  }

  const creditos = distribuirCreditosFaturas(
    faturas,
    compras ? parcelasAteReferencia(parcelas, compras, dataHoje) : parcelas,
    pagamentos?.filter((p) => p.dataPagamento <= dataHoje)
  );
  for (const f of faturas.filter((x) => x.dataVencimento.slice(0, 7) === competencia)) {
    const estado = creditos.porFatura.get(f.id);
    if (!estado || estado.total <= 0) continue;
    const totalFatura = estado.total;
    const saldo = estado.saldo;
    const status =
      saldo === 0 ? 'pago' : f.dataVencimento < dataHoje ? 'atrasado' : 'pendente';
    itens.push({
      id: `ag-fat-${f.id}`,
      titulo: `Vencimento de fatura (${f.competencia})`,
      data: f.dataVencimento,
      valorCentavos: saldo === 0 ? totalFatura : saldo,
      tipo: 'fatura',
      status,
    });
  }

  return itens.sort((a, b) => a.data.localeCompare(b.data));
}
