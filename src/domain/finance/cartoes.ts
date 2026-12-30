import { deslocarCompetencia, obterCompetencia } from '@/domain/finance/date';
import { dividirParcelasExatas } from '@/domain/finance/money';
import type {
  Cartao,
  CompraCartao,
  Centavos,
  CompetenciaMensal,
  DataISO,
  Fatura,
  PagamentoFatura,
  ParcelaCartao,
} from '@/domain/types/finance';

/**
 * Convenção documentada de competência para compras no cartão (B05/B06):
 * - Em meses menores que `diaFechamento` (ex.: fechamento 31 em fevereiro), o fechamento efetivo
 *   ocorre no último dia do mês, preservando o dia 31 configurado para os meses seguintes.
 * - Compras realizadas até o dia de fechamento efetivo (inclusive) entram na fatura da competência atual.
 * - Compras realizadas após o dia de fechamento efetivo entram na fatura do mês seguinte.
 */
function montarDataNoMes(competencia: CompetenciaMensal, diaDesejado: number): DataISO {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  const ultimoDiaMes = new Date(ano, mes, 0).getDate();
  const diaAjustado = Math.max(1, Math.min(diaDesejado, ultimoDiaMes));
  return `${competencia}-${String(diaAjustado).padStart(2, '0')}`;
}

/**
 * B05 & B06: Gera datas de fechamento e vencimento garantindo que o vencimento
 * nunca seja anterior ao fechamento (rola para o mês seguinte quando diaVencimento < diaFechamento).
 */
export function calcularDatasFatura(
  competencia: CompetenciaMensal,
  diaFechamento: number,
  diaVencimento: number
): { dataFechamento: DataISO; dataVencimento: DataISO } {
  const dataFechamento = montarDataNoMes(competencia, diaFechamento);
  const vencimentoMesmoMes = montarDataNoMes(competencia, diaVencimento);
  const dataVencimento =
    diaVencimento < diaFechamento
      ? montarDataNoMes(deslocarCompetencia(competencia, 1), diaVencimento)
      : vencimentoMesmoMes;

  return { dataFechamento, dataVencimento };
}

export function calcularCompetenciaPrimeiraParcela(
  dataCompra: DataISO,
  diaFechamento: number
): CompetenciaMensal {
  const competenciaCompra = obterCompetencia(dataCompra);
  const dataFechamentoMes = montarDataNoMes(competenciaCompra, diaFechamento);
  return dataCompra <= dataFechamentoMes
    ? competenciaCompra
    : deslocarCompetencia(competenciaCompra, 1);
}

interface PlanoParcela {
  numeroParcela: number;
  totalParcelas: number;
  valorCentavos: Centavos;
  competencia: CompetenciaMensal;
}

/**
 * Gera o plano exato de parcelas para 1..MAX_PARCELAS_CARTAO (120).
 */
export function gerarPlanoParcelas(
  valorTotalCentavos: Centavos,
  quantidadeParcelas: number,
  dataCompra: DataISO,
  diaFechamento: number
): PlanoParcela[] {
  const valores = dividirParcelasExatas(valorTotalCentavos, quantidadeParcelas);
  const primeiraCompetencia = calcularCompetenciaPrimeiraParcela(
    dataCompra,
    diaFechamento
  );

  return valores.map((valorCentavos, indice) => ({
    numeroParcela: indice + 1,
    totalParcelas: quantidadeParcelas,
    valorCentavos,
    competencia: deslocarCompetencia(primeiraCompetencia, indice),
  }));
}

/** Valor líquido de uma parcela descontando eventual estorno parcial ou total. */
export function valorLiquidoParcela(parcela: ParcelaCartao): Centavos {
  if (parcela.estornada) return 0;
  return Math.max(0, parcela.valorCentavos - (parcela.valorEstornadoCentavos ?? 0));
}

interface AvaliacaoFatura {
  /** Ciclo de fechamento da fatura (A04): separada da situação de pagamento. */
  ciclo: 'aberta' | 'fechada';
  /** Situação de pagamento explícita na data de referência (A04/B09). */
  situacaoPagamento:
    'quitada_zerada' | 'em_aberto' | 'parcial' | 'paga' | 'vencida' | 'credito';
  /** Indica fatura vencida e ainda com saldo devido > 0. */
  emAtraso: boolean;
  /** Situação compatível com o campo persistido `Fatura['situacao']`. */
  situacaoPersistida: Fatura['situacao'];
  saldoRestanteCentavos: Centavos;
  creditoExcedenteCentavos: Centavos;
}

/**
 * A04 & B09: Separa ciclo de fechamento (aberta/fechada) de situação de pagamento
 * (em aberto, parcial, paga, vencida, crédito excedente), evitando que faturas fechadas
 * ou vencidas sem pagamento permaneçam rotuladas como "abertas".
 */
export function avaliarCicloESituacaoFatura(
  fatura: Pick<Fatura, 'dataFechamento' | 'dataVencimento'>,
  totalParcelasAtivasCentavos: Centavos,
  totalPagoCentavos: Centavos,
  dataReferencia: DataISO
): AvaliacaoFatura {
  const ciclo: AvaliacaoFatura['ciclo'] =
    dataReferencia > fatura.dataFechamento ? 'fechada' : 'aberta';

  if (totalParcelasAtivasCentavos <= 0) {
    const temCredito = totalPagoCentavos > 0;
    return {
      ciclo,
      situacaoPagamento: temCredito ? 'credito' : 'quitada_zerada',
      emAtraso: false,
      situacaoPersistida: temCredito ? 'paga' : ciclo,
      saldoRestanteCentavos: 0,
      creditoExcedenteCentavos: totalPagoCentavos,
    };
  }

  if (totalPagoCentavos >= totalParcelasAtivasCentavos) {
    const credito = totalPagoCentavos - totalParcelasAtivasCentavos;
    return {
      ciclo,
      situacaoPagamento: credito > 0 ? 'credito' : 'paga',
      emAtraso: false,
      situacaoPersistida: 'paga',
      saldoRestanteCentavos: 0,
      creditoExcedenteCentavos: credito,
    };
  }

  const saldoRestanteCentavos = totalParcelasAtivasCentavos - totalPagoCentavos;
  const emAtraso = dataReferencia > fatura.dataVencimento;

  if (totalPagoCentavos > 0) {
    return {
      ciclo,
      situacaoPagamento: emAtraso ? 'vencida' : 'parcial',
      emAtraso,
      situacaoPersistida: 'parcial',
      saldoRestanteCentavos,
      creditoExcedenteCentavos: 0,
    };
  }

  return {
    ciclo,
    situacaoPagamento: emAtraso ? 'vencida' : 'em_aberto',
    emAtraso,
    situacaoPersistida: ciclo,
    saldoRestanteCentavos,
    creditoExcedenteCentavos: 0,
  };
}

/**
 * B07, B08, B09, A04: Recalcula estado persistido, saldo devedor e crédito excedente de uma fatura.
 * Quando `dataFechamento` e `dataReferencia` são fornecidos, faturas fechadas sem pagamento assumem `'fechada'`.
 */
export function recalcularEstadoFatura(
  totalParcelasAtivasCentavos: Centavos,
  totalPagoCentavos: Centavos,
  contexto?: {
    dataFechamento?: DataISO;
    dataVencimento?: DataISO;
    dataReferencia?: DataISO;
  }
): {
  situacao: Fatura['situacao'];
  saldoRestanteCentavos: Centavos;
  creditoExcedenteCentavos: Centavos;
} {
  if (contexto?.dataFechamento && contexto.dataReferencia) {
    const avaliacao = avaliarCicloESituacaoFatura(
      {
        dataFechamento: contexto.dataFechamento,
        dataVencimento: contexto.dataVencimento ?? contexto.dataFechamento,
      },
      totalParcelasAtivasCentavos,
      totalPagoCentavos,
      contexto.dataReferencia
    );
    return {
      situacao: avaliacao.situacaoPersistida,
      saldoRestanteCentavos: avaliacao.saldoRestanteCentavos,
      creditoExcedenteCentavos: avaliacao.creditoExcedenteCentavos,
    };
  }

  if (totalParcelasAtivasCentavos <= 0) {
    return {
      situacao: totalPagoCentavos > 0 ? 'paga' : 'aberta',
      saldoRestanteCentavos: 0,
      creditoExcedenteCentavos: totalPagoCentavos,
    };
  }

  if (totalPagoCentavos >= totalParcelasAtivasCentavos) {
    return {
      situacao: 'paga',
      saldoRestanteCentavos: 0,
      creditoExcedenteCentavos: totalPagoCentavos - totalParcelasAtivasCentavos,
    };
  }

  if (totalPagoCentavos > 0) {
    return {
      situacao: 'parcial',
      saldoRestanteCentavos: totalParcelasAtivasCentavos - totalPagoCentavos,
      creditoExcedenteCentavos: 0,
    };
  }

  return {
    situacao: 'aberta',
    saldoRestanteCentavos: totalParcelasAtivasCentavos,
    creditoExcedenteCentavos: 0,
  };
}

/** Reconstitui estornos conhecidos no corte, na mesma ordem inversa usada no repositório.
 * Registros legados sem eventos preservam o valor original disponível, sem inventar uma data.
 */
export function parcelasAteReferencia(
  parcelas: ParcelaCartao[],
  compras: CompraCartao[],
  ref: DataISO
) {
  const porCompra = new Map(
    compras.filter((c) => c.dataCompra <= ref).map((c) => [c.id, c])
  );
  const grupos = new Map<string, ParcelaCartao[]>();
  for (const p of parcelas) {
    if (!porCompra.has(p.compraCartaoId)) continue;
    const grupo = grupos.get(p.compraCartaoId) ?? [];
    grupo.push(p);
    grupos.set(p.compraCartaoId, grupo);
  }
  return [...grupos.entries()].flatMap(([id, grupo]) => {
    const compra = porCompra.get(id)!;
    const eventos = (compra.historicoEventos ?? []).filter(
      (e) => e.tipo === 'estorno_total' || e.tipo === 'estorno_parcial'
    );
    if (!eventos.length || eventos.every((e) => e.data <= ref)) return grupo;
    let restante = eventos
      .filter((e) => e.data <= ref)
      .reduce((s, e) => s + (e.valorCentavos ?? 0), 0);
    return [...grupo]
      .sort((a, b) => b.numeroParcela - a.numeroParcela)
      .map((p) => {
        const valor = Math.min(p.valorCentavos, restante);
        restante -= valor;
        return {
          ...p,
          valorEstornadoCentavos: valor,
          estornada: valor === p.valorCentavos,
        };
      });
  });
}

/** Distribui créditos por cartão e ordem de fechamento, sem pagamentos fictícios.
 * Os registros persistidos são fatos brutos; o crédito aplicado é uma visão recalculável.
 */
export function distribuirCreditosFaturas(
  faturas: Fatura[],
  parcelas: ParcelaCartao[],
  pagamentos?: PagamentoFatura[]
) {
  const totais = new Map<string, number>();
  const pagos = new Map<string, number>();
  for (const p of parcelas)
    totais.set(p.faturaId, (totais.get(p.faturaId) ?? 0) + valorLiquidoParcela(p));
  for (const p of pagamentos ?? [])
    pagos.set(p.faturaId, (pagos.get(p.faturaId) ?? 0) + p.valorCentavos);
  const creditoPorCartao = new Map<string, number>();
  const porFatura = new Map<
    string,
    {
      total: number;
      pago: number;
      creditoAplicado: number;
      saldo: number;
      creditoGerado: number;
    }
  >();
  for (const f of [...faturas].sort(
    (a, b) => a.competencia.localeCompare(b.competencia) || a.id.localeCompare(b.id)
  )) {
    const total = totais.get(f.id) ?? 0;
    const pago = pagamentos ? (pagos.get(f.id) ?? 0) : f.valorPagoCentavos;
    const anterior = creditoPorCartao.get(f.cartaoId) ?? 0;
    const divida = Math.max(0, total - pago);
    const creditoAplicado = Math.min(anterior, divida);
    const creditoGerado = Math.max(0, pago - total);
    porFatura.set(f.id, {
      total,
      pago,
      creditoAplicado,
      saldo: divida - creditoAplicado,
      creditoGerado,
    });
    creditoPorCartao.set(f.cartaoId, anterior - creditoAplicado + creditoGerado);
  }
  return { porFatura, creditoPorCartao };
}

interface ResumoCartao {
  cartaoId: string;
  faturaAtualCentavos: Centavos;
  valorPagoFaturaAtualCentavos: Centavos;
  saldoRestanteFaturaAtualCentavos: Centavos;
  creditoExcedenteFaturaAtualCentavos: Centavos;
  creditoAplicadoFaturaAtualCentavos: Centavos;
  creditoTotalCartaoCentavos: Centavos;
  comprometidoTotalAbertoCentavos: Centavos;
  limiteBancarioDisponivelCentavos: Centavos;
  limitePessoalDisponivelCentavos: Centavos;
  parcelasFuturasCentavos: Centavos;
}

export function calcularResumoCartao(
  cartao: Cartao,
  faturas: Fatura[],
  parcelas: ParcelaCartao[],
  pagamentos: PagamentoFatura[],
  competenciaAtual: CompetenciaMensal
): ResumoCartao {
  const parcelasAtivas = parcelas.filter(
    (p) => p.cartaoId === cartao.id && valorLiquidoParcela(p) > 0
  );
  const faturasCartao = faturas.filter((f) => f.cartaoId === cartao.id);
  const faturaAtual = faturasCartao.find((f) => f.competencia === competenciaAtual);

  const faturaAtualCentavos = parcelasAtivas
    .filter((p) => p.competencia === competenciaAtual)
    .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);

  const creditos = distribuirCreditosFaturas(faturasCartao, parcelasAtivas, pagamentos);
  const atual = faturaAtual ? creditos.porFatura.get(faturaAtual.id) : undefined;
  const valorPagoFaturaAtualCentavos = atual?.pago ?? 0;

  const parcelasFuturasCentavos = parcelasAtivas
    .filter((p) => p.competencia > competenciaAtual)
    .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);
  const faturasIds = new Set(faturasCartao.map((f) => f.id));
  const parcelasSemFatura = parcelasAtivas
    .filter((p) => !faturasIds.has(p.faturaId))
    .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);
  const creditoTotalCartaoCentavos = creditos.creditoPorCartao.get(cartao.id) ?? 0;
  const comprometidoTotalAbertoCentavos =
    parcelasSemFatura + [...creditos.porFatura.values()].reduce((s, f) => s + f.saldo, 0);

  return {
    cartaoId: cartao.id,
    faturaAtualCentavos,
    valorPagoFaturaAtualCentavos,
    saldoRestanteFaturaAtualCentavos: atual?.saldo ?? faturaAtualCentavos,
    creditoExcedenteFaturaAtualCentavos: atual?.creditoGerado ?? 0,
    creditoAplicadoFaturaAtualCentavos: atual?.creditoAplicado ?? 0,
    creditoTotalCartaoCentavos,
    comprometidoTotalAbertoCentavos,
    limiteBancarioDisponivelCentavos:
      cartao.limiteBancarioCentavos - comprometidoTotalAbertoCentavos,
    limitePessoalDisponivelCentavos: cartao.limitePessoalCentavos - faturaAtualCentavos,
    parcelasFuturasCentavos,
  };
}

interface ProjecaoFaturaMensal {
  competencia: CompetenciaMensal;
  totalCentavos: Centavos;
}

export function calcularCompromissosFuturosCartoes(
  faturas: Fatura[],
  parcelas: ParcelaCartao[],
  pagamentos: PagamentoFatura[],
  competenciaInicial: CompetenciaMensal,
  meses = 6
): ProjecaoFaturaMensal[] {
  const { porFatura } = distribuirCreditosFaturas(faturas, parcelas, pagamentos);
  const resultado: ProjecaoFaturaMensal[] = [];
  for (let i = 0; i < meses; i++) {
    const comp = deslocarCompetencia(competenciaInicial, i);
    const totalCentavos = faturas
      .filter((f) => f.dataVencimento.startsWith(comp))
      .reduce((acc, f) => acc + (porFatura.get(f.id)?.saldo ?? 0), 0);
    resultado.push({ competencia: comp, totalCentavos });
  }
  return resultado;
}
