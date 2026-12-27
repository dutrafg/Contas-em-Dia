import type {
  Receita,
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
}

/** Caixa acumulado: cartão só sai no pagamento. Reserva não aportada permanece comprometida.
 * Aportes de uma reserva específica podem ocorrer em competências posteriores.
 */
export function calcularSaldoAte(base: BaseSaldo, referencia: DataISO) {
  const recebidas = base.receitas.filter(
    (r) =>
      r.situacao === 'recebida' && (r.dataRecebimento ?? r.dataPrevista) <= referencia
  );
  const ids = new Set(recebidas.map((r) => r.id));
  const despesas = base.despesas.filter(
    (d) => d.situacao === 'realizada' && !d.compraCartaoId && d.data <= referencia
  );
  const aportes = base.aportes.filter((a) => a.data <= referencia);
  const resgates = base.resgates.filter((r) => r.data <= referencia);
  const pagamentos = base.pagamentosFatura.filter((p) => p.dataPagamento <= referencia);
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
  const saldoEfetivoCentavos = recebido - gasto - investido + resgatado;
  return {
    saldoEfetivoCentavos,
    reservaPendenteCentavos,
    saldoLivreCentavos: saldoEfetivoCentavos - reservaPendenteCentavos,
  };
}

/** Obrigações pendentes até o fim da competência escolhida, inclusive atrasadas.
 * O pagamento efetivo permanece no caixa; somente o restante é reservado como compromisso. */
export function calcularCompromissosAte(
  base: BaseSaldo & {
    faturas: Fatura[];
    parcelasCartao: ParcelaCartao[];
    comprasCartao: CompraCartao[];
  },
  competencia: CompetenciaMensal,
  ref: DataISO
) {
  const pendentes = base.despesas
    .filter(
      (d) =>
        !d.compraCartaoId &&
        d.competencia <= competencia &&
        (d.situacao === 'prevista' || d.data > ref)
    )
    .reduce((s, d) => s + d.valorCentavos, 0);
  const compras = new Set(
    base.comprasCartao.filter((c) => c.dataCompra <= ref).map((c) => c.id)
  );
  const total = new Map<string, number>();
  const pago = new Map<string, number>();
  for (const p of base.parcelasCartao)
    if (compras.has(p.compraCartaoId) && !p.estornada)
      total.set(
        p.faturaId,
        (total.get(p.faturaId) ?? 0) +
          Math.max(0, p.valorCentavos - (p.valorEstornadoCentavos ?? 0))
      );
  for (const p of base.pagamentosFatura)
    if (p.dataPagamento <= ref)
      pago.set(p.faturaId, (pago.get(p.faturaId) ?? 0) + p.valorCentavos);
  const faturas = base.faturas
    .filter((f) => f.dataVencimento.slice(0, 7) <= competencia)
    .reduce((s, f) => s + Math.max(0, (total.get(f.id) ?? 0) - (pago.get(f.id) ?? 0)), 0);
  return {
    despesasPendentesCentavos: pendentes,
    faturasPendentesCentavos: faturas,
    totalCentavos: pendentes + faturas,
  };
}
