import { Card } from '@/components/ui/Card';
import { formatarCompetenciaBR, formatarDataBR } from '@/domain/finance/date';
import type { ResumoFechamentoMensal } from '@/domain/finance/fechamentoMensal';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';

interface FechamentoMensalPanelProps {
  fechamento: ResumoFechamentoMensal;
}

function formatarDelta(centavos: number | null): string {
  if (centavos === null) return 'Primeiro mês da edição';
  if (centavos === 0) return 'Igual ao mês anterior';
  const sinal = centavos > 0 ? '+' : '-';
  return `${sinal}${formatarMoedaBRL(Math.abs(centavos))} vs. mês anterior`;
}

export function FechamentoMensalPanel({ fechamento }: FechamentoMensalPanelProps) {
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink-primary">
            Fechamento mensal — {formatarCompetenciaBR(fechamento.competencia)}
          </h2>
          <p className="text-xs text-ink-secondary">
            Até {formatarDataBR(fechamento.dataReferencia)} · valores realizados até a
            data de referência.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-secondary">Receitas recebidas</p>
          <p className="tabular-money mt-1 text-lg font-semibold text-semantic-positive">
            {formatarMoedaBRL(fechamento.receitasRecebidasCentavos)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {formatarDelta(fechamento.variacaoReceitasMesAnteriorCentavos)}
          </p>
        </div>

        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-secondary">Gastos pagos</p>
          <p className="tabular-money mt-1 text-lg font-semibold text-semantic-danger">
            {formatarMoedaBRL(fechamento.despesasPagasCentavos)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {formatarDelta(fechamento.variacaoDespesasMesAnteriorCentavos)}
          </p>
        </div>

        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-secondary">Mercado / Cartões</p>
          <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
            {formatarMoedaBRL(fechamento.gastoMercadoCentavos)} /{' '}
            {formatarMoedaBRL(fechamento.gastoCartoesCentavos)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            A pagar: {formatarMoedaBRL(fechamento.compromissosPendentesCentavos)}
          </p>
        </div>

        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-secondary">Reservas e aportes</p>
          <p className="tabular-money mt-1 text-sm font-semibold text-accent">
            Aportado: {formatarMoedaBRL(fechamento.aportesMesCentavos)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Falta investir no mês: {formatarMoedaBRL(fechamento.reservaPendenteCentavos)}
            {fechamento.resgatesMesCentavos > 0
              ? ` · Resgates: ${formatarMoedaBRL(fechamento.resgatesMesCentavos)}`
              : ''}
            {fechamento.transferenciasEmergenciaCentavos !== 0 && (
              <>
                {' '}
                · Transferências externas:{' '}
                {formatarMoedaBRL(fechamento.transferenciasEmergenciaCentavos)}
              </>
            )}
          </p>
        </div>
      </div>

      {fechamento.porCategoria.length > 0 && (
        <div className="border-t border-line-subtle pt-3">
          <p className="mb-2 text-xs font-medium text-ink-secondary">
            Principais categorias do mês
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {fechamento.porCategoria.slice(0, 6).map((cat) => (
              <div
                key={cat.categoriaId}
                className="flex items-center justify-between rounded-control border border-line-subtle px-3 py-2 text-xs"
              >
                <span className="truncate font-medium text-ink-primary">{cat.nome}</span>
                <span className="tabular-money shrink-0 text-ink-secondary">
                  {formatarMoedaBRL(cat.totalCentavos)} ({cat.percentual}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
