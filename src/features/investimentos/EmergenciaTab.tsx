import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatarDataBR } from '@/domain/finance/date';
import type { resumirEmergencias } from '@/domain/finance/emergencia';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import type { Centavos, Emergencia } from '@/domain/types/finance';

interface EmergenciaTabProps {
  emergencias: Emergencia[];
  resumoEmergencia: ReturnType<typeof resumirEmergencias>;
  onReporIntegral: (emergenciaId: string, valorPendente: Centavos) => Promise<void>;
}

export function EmergenciaTab({
  emergencias,
  resumoEmergencia,
  onReporIntegral,
}: EmergenciaTabProps) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start gap-3">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-semantic-warning"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              Proteção da reserva de emergência
            </h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Retiradas da reserva externa só movimentam o caixa quando você confirma a
              transferência. Não contam como receita. Para aplicações já cadastradas,
              registre o resgate separadamente.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Retiradas (mês / ano)</p>
            <p className="tabular-money mt-1 text-base font-semibold text-ink-primary">
              {resumoEmergencia.retiradasMes} / {resumoEmergencia.retiradasAno}
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Total utilizado</p>
            <p className="tabular-money mt-1 text-base font-semibold text-semantic-danger">
              {formatarMoedaBRL(resumoEmergencia.totalUtilizadoCentavos)}
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Total reposto</p>
            <p className="tabular-money mt-1 text-base font-semibold text-semantic-positive">
              {formatarMoedaBRL(resumoEmergencia.totalRepostoCentavos)}
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Pendente de reposição</p>
            <p className="tabular-money mt-1 text-base font-semibold text-semantic-warning">
              {formatarMoedaBRL(resumoEmergencia.valorPendenteReposicaoCentavos)}
            </p>
          </div>
        </div>
      </Card>

      {emergencias.length === 0 ? (
        <EmptyState
          icone={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
          titulo="Nenhuma retirada da reserva de emergência"
          descricao="Quando precisar complementar gastos com a reserva, registre aqui para acompanhar motivos e reposições."
        />
      ) : (
        <Card className="divide-y divide-line-subtle p-0">
          {emergencias.map((emg) => {
            const pendente = emg.valorRetiradoCentavos - emg.valorRepostoCentavos;
            return (
              <div
                key={emg.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="text-sm font-medium text-ink-primary">{emg.motivo}</p>
                  <p className="text-xs text-ink-muted">
                    {formatarDataBR(emg.dataRetirada)} ·{' '}
                    {emg.origemReserva === 'externa_pre_2027'
                      ? 'Reserva externa pré-2027'
                      : 'Reserva 2027'}{' '}
                    ·{' '}
                    {emg.transferidaAoCaixa
                      ? 'Transferência ao caixa'
                      : 'Controle informativo'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular-money text-sm font-semibold text-ink-primary">
                    {formatarMoedaBRL(emg.valorRetiradoCentavos)}
                  </span>
                  {pendente > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void onReporIntegral(emg.id, pendente)}
                    >
                      Repor {formatarMoedaBRL(pendente)}
                    </Button>
                  ) : (
                    <Badge tone="positive">Reposto</Badge>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
