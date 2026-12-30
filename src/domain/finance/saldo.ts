import { distribuirCreditosFaturas, parcelasAteReferencia } from './cartoes';
import { movimentacaoCaixaEmergencia } from './emergencia';
import { DATA_INICIO_EDICAO_2027 } from '@/domain/finance/date';
import type {
  Receita,
  Emergencia,
  Despesa,
  Aporte,
  Resgate,
  PagamentoFatura,
  Reserva,
  DataISO,
  Fatura,
  ParcelaCartao,
  CompraCartao,
  CompetenciaMensal,
} from '@/domain/types/finance';

interface BaseSaldo {
  receitas: Receita[];
  despesas: Despesa[];
  aportes: Aporte[];
  resgates: Resgate[];
  pagamentosFatura: PagamentoFatura[];
  reservas: Reserva[];
  emergencias?: Emergencia[];
}

interface AlertaRegistrosLegados {
  total: number;
  receitas: number;
  despesas: number;
  aportes: number;
  resgates: number;
  pagamentosFatura: number;
}

/**
 * Identifica registros anteriores ao início da edição (ex.: < 2027-01-01) sem excluí-los
 * silenciosamente, permitindo aviso explícito na interface e exclusão do motor de saldo (A06).
 */
export function detectarRegistrosAnterioresAEdicao(
  base: BaseSaldo,
  dataInicio: DataISO = DATA_INICIO_EDICAO_2027
): AlertaRegistrosLegados {
  const receitas = base.receitas.filter(
    (r) => (r.dataRecebimento ?? r.dataPrevista) < dataInicio
  ).length;
  const despesas = base.despesas.filter((d) => d.data < dataInicio).length;
  const aportes = base.aportes.filter((a) => a.data < dataInicio).length;
  const resgates = base.resgates.filter((r) => r.data < dataInicio).length;
  const pagamentosFatura = base.pagamentosFatura.filter(
    (p) => p.dataPagamento < dataInicio
  ).length;

  return {
    total: receitas + despesas + aportes + resgates + pagamentosFatura,
    receitas,
    despesas,
    aportes,
    resgates,
    pagamentosFatura,
  };
}

/**
 * Caixa acumulado a partir do início da edição (A06):
 * - Ignora lançamentos anteriores a dataInicio sem apagá-los da base.
 * - Compra no cartão só sai do caixa no pagamento da fatura.
 * - Reserva não aportada permanece comprometida.
 */
export function calcularSaldoAte(
  base: BaseSaldo,
  referencia: DataISO,
  dataInicio: DataISO = DATA_INICIO_EDICAO_2027
) {
  const recebidas = base.receitas.filter((r) => {
    const dataEfetiva = r.dataRecebimento ?? r.dataPrevista;
    return (
      r.situacao === 'recebida' && dataEfetiva >= dataInicio && dataEfetiva <= referencia
    );
  });
  const ids = new Set(recebidas.map((r) => r.id));
  const despesas = base.despesas.filter(
    (d) =>
      d.situacao === 'realizada' &&
      !d.compraCartaoId &&
      d.data >= dataInicio &&
      d.data <= referencia
  );
  const aportes = base.aportes.filter(
    (a) => a.data >= dataInicio && a.data <= referencia
  );
  const resgates = base.resgates.filter(
    (r) => r.data >= dataInicio && r.data <= referencia
  );
  const pagamentos = base.pagamentosFatura.filter(
    (p) => p.dataPagamento >= dataInicio && p.dataPagamento <= referencia
  );
  const reservas = base.reservas.filter((r) => ids.has(r.receitaId));
  const soma = <T>(lista: T[], fn: (item: T) => number) =>
    lista.reduce((s, item) => s + fn(item), 0);
  const recebido = soma(recebidas, (r) => r.valorCentavos);
  const gasto =
    soma(despesas, (d) => d.valorCentavos) + soma(pagamentos, (p) => p.valorCentavos);
  const investido = soma(aportes, (a) => a.valorCentavos);
  const resgatado = soma(resgates, (r) => r.valorLiquidoCentavos);
  const obrigatorio = soma(reservas, (r) => r.valorObrigatorioCentavos);
  const aplicado = soma(aportes, (a) => a.valorCentavos);
  const reservaPendenteCentavos = Math.max(0, obrigatorio - aplicado);
  const saldoEfetivoCentavos =
    recebido -
    gasto -
    investido +
    resgatado +
    movimentacaoCaixaEmergencia(base.emergencias ?? [], dataInicio, referencia).liquido;
  return {
    saldoEfetivoCentavos,
    reservaPendenteCentavos,
    saldoLivreCentavos: saldoEfetivoCentavos - reservaPendenteCentavos,
  };
}

/**
 * Obrigações pendentes dentro da edição até o fim da competência escolhida, inclusive atrasadas.
 * O pagamento efetivo permanece no caixa; somente o restante é reservado como compromisso.
 */
export function calcularCompromissosAte(
  base: BaseSaldo & {
    faturas: Fatura[];
    parcelasCartao: ParcelaCartao[];
    comprasCartao: CompraCartao[];
  },
  competencia: CompetenciaMensal,
  ref: DataISO,
  dataInicio: DataISO = DATA_INICIO_EDICAO_2027
) {
  const pendentes = base.despesas
    .filter(
      (d) =>
        !d.compraCartaoId &&
        d.data >= dataInicio &&
        d.competencia <= competencia &&
        (d.situacao === 'prevista' || d.data > ref)
    )
    .reduce((s, d) => s + d.valorCentavos, 0);
  const creditos = distribuirCreditosFaturas(
    base.faturas,
    parcelasAteReferencia(
      base.parcelasCartao,
      base.comprasCartao.filter((c) => c.dataCompra >= dataInicio),
      ref
    ),
    base.pagamentosFatura.filter(
      (p) => p.dataPagamento >= dataInicio && p.dataPagamento <= ref
    )
  );
  const faturas = base.faturas
    .filter(
      (f) => f.dataVencimento >= dataInicio && f.dataVencimento.slice(0, 7) <= competencia
    )
    .reduce((s, f) => s + (creditos.porFatura.get(f.id)?.saldo ?? 0), 0);
  return {
    despesasPendentesCentavos: pendentes,
    faturasPendentesCentavos: faturas,
    totalCentavos: pendentes + faturas,
  };
}
