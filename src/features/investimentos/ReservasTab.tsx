import { PiggyBank } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import type { Centavos, CompetenciaMensal } from '@/domain/types/finance';

interface ResumoReservasProps {
  competencia: CompetenciaMensal;
  percentualCumprimento: number;
  reservaObrigatoriaTotalCentavos: Centavos;
  aportesRealizadosCentavos: Centavos;
  reservaPendenteCentavos: Centavos;
}

export function ReservasTab({
  competencia,
  percentualCumprimento,
  reservaObrigatoriaTotalCentavos,
  aportesRealizadosCentavos,
  reservaPendenteCentavos,
}: ResumoReservasProps) {
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <PiggyBank className="h-5 w-5 text-accent" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink-primary">
            Cumprimento das reservas ({competencia})
          </h2>
        </div>
        <Badge tone={percentualCumprimento >= 100 ? 'positive' : 'warning'}>
          {percentualCumprimento}% cumprido
        </Badge>
      </div>

      <ProgressBar
        percentual={percentualCumprimento}
        tone={percentualCumprimento >= 100 ? 'positive' : 'info'}
        rotuloAcessivel="Percentual de cumprimento das reservas"
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-muted">Obrigatório reservar</p>
          <p className="tabular-money mt-1 text-lg font-semibold text-ink-primary">
            {formatarMoedaBRL(reservaObrigatoriaTotalCentavos)}
          </p>
        </div>
        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-muted">Aportes realizados</p>
          <p className="tabular-money mt-1 text-lg font-semibold text-semantic-positive">
            {formatarMoedaBRL(aportesRealizadosCentavos)}
          </p>
        </div>
        <div className="rounded-control bg-surface-canvas p-3">
          <p className="text-xs text-ink-muted">Falta aportar</p>
          <p className="tabular-money mt-1 text-lg font-semibold text-semantic-warning">
            {formatarMoedaBRL(reservaPendenteCentavos)}
          </p>
        </div>
      </div>
    </Card>
  );
}
