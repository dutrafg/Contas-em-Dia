import { deslocarCompetencia, obterCompetencia } from '@/domain/finance/date';
import { dividirParcelasExatas } from '@/domain/finance/money';
import type {
  Cartao,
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
function montarDataNoMes(
  competencia: CompetenciaMensal,
  diaDesejado: number
): DataISO {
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
 * Gera o plano exato de parcelas para qualquer quantidade >= 1 (sem teto artificial de 12 meses).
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

/**
 * B07, B08, B09: Recalcula estado, saldo devedor e crédito excedente de uma fatura de forma centralizada.
 */
export function recalcularEstadoFatura(
  totalParcelasAtivasCentavos: Centavos,
  totalPagoCentavos: Centavos
): {
  situacao: Fatura['situacao'];
  saldoRestanteCentavos: Centavos;
  creditoExcedenteCentavos: Centavos;
} {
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

interface ResumoCartao {
  cartaoId: string;
  faturaAtualCentavos: Centavos;
  valorPagoFaturaAtualCentavos: Centavos;
  saldoRestanteFaturaAtualCentavos: Centavos;
  creditoExcedenteFaturaAtualCentavos: Centavos;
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

  const valorPagoFaturaAtualCentavos = faturaAtual
    ? pagamentos
        .filter((pg) => pg.faturaId === faturaAtual.id)
        .reduce((acc, pg) => acc + pg.valorCentavos, 0)
    : 0;

  const estadoAtual = recalcularEstadoFatura(
    faturaAtualCentavos,
    valorPagoFaturaAtualCentavos
  );

  const parcelasFuturasCentavos = parcelasAtivas
    .filter((p) => p.competencia > competenciaAtual)
    .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);

  const totalParcelasCartao = parcelasAtivas.reduce(
    (acc, p) => acc + valorLiquidoParcela(p),
    0
  );
  const totalPagamentosCartao = pagamentos
    .filter((pg) => pg.cartaoId === cartao.id)
    .reduce((acc, pg) => acc + pg.valorCentavos, 0);

  const comprometidoTotalAbertoCentavos = Math.max(
    0,
    totalParcelasCartao - totalPagamentosCartao
  );

  return {
    cartaoId: cartao.id,
    faturaAtualCentavos,
    valorPagoFaturaAtualCentavos,
    saldoRestanteFaturaAtualCentavos: estadoAtual.saldoRestanteCentavos,
    creditoExcedenteFaturaAtualCentavos: estadoAtual.creditoExcedenteCentavos,
    comprometidoTotalAbertoCentavos,
    limiteBancarioDisponivelCentavos:
      cartao.limiteBancarioCentavos - comprometidoTotalAbertoCentavos,
    limitePessoalDisponivelCentavos:
      cartao.limitePessoalCentavos - faturaAtualCentavos,
    parcelasFuturasCentavos,
  };
}

interface ProjecaoFaturaMensal {
  competencia: CompetenciaMensal;
  totalCentavos: Centavos;
}

export function calcularCompromissosFuturosCartoes(
  parcelas: ParcelaCartao[],
  competenciaInicial: CompetenciaMensal,
  meses = 6
): ProjecaoFaturaMensal[] {
  const resultado: ProjecaoFaturaMensal[] = [];
  for (let i = 0; i < meses; i++) {
    const comp = deslocarCompetencia(competenciaInicial, i);
    const totalCentavos = parcelas
      .filter((p) => p.competencia === comp)
      .reduce((acc, p) => acc + valorLiquidoParcela(p), 0);
    resultado.push({ competencia: comp, totalCentavos });
  }
  return resultado;
}
