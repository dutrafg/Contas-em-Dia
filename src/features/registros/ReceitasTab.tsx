import { useApp } from '@/app/useApp';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatarDataBR } from '@/domain/finance/date';
import { formatarMoedaBRL } from '@/domain/finance/money';
import type { Centavos, Receita } from '@/domain/types/finance';

interface ResumoReceitasView {
  totalRecebidoCentavos: Centavos;
  totalPendenteCentavos: Centavos;
  reservaSalarioCentavos: Centavos;
  reservaPersonalCentavos: Centavos;
}

interface ReceitasTabProps {
  receitasMes: Receita[];
  resumoReceitas: ResumoReceitasView;
  onNovaReceita: () => void;
  onConfirmarRecebimento: (receita: Receita) => Promise<void>;
  onExcluirReceita: (receita: Receita) => Promise<void>;
}

export function ReceitasTab({
  receitasMes,
  resumoReceitas,
  onNovaReceita,
  onConfirmarRecebimento,
  onExcluirReceita,
}: ReceitasTabProps) {
  const { configuracao } = useApp();
  const pctSalario = configuracao?.percentualReservaSalario ?? 10;
  const pctPersonal = configuracao?.percentualReservaPersonal ?? 30;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs text-ink-secondary">Total recebido</p>
          <p className="tabular-money mt-1 text-xl font-semibold text-semantic-positive">
            {formatarMoedaBRL(resumoReceitas.totalRecebidoCentavos)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-ink-secondary">Receitas pendentes</p>
          <p className="tabular-money mt-1 text-xl font-semibold text-ink-primary">
            {formatarMoedaBRL(resumoReceitas.totalPendenteCentavos)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-ink-secondary">Reserva salário</p>
          <p className="tabular-money mt-1 text-xl font-semibold text-accent">
            {formatarMoedaBRL(resumoReceitas.reservaSalarioCentavos)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-ink-secondary">Reserva personal</p>
          <p className="tabular-money mt-1 text-xl font-semibold text-accent">
            {formatarMoedaBRL(resumoReceitas.reservaPersonalCentavos)}
          </p>
        </Card>
      </div>

      {receitasMes.length === 0 ? (
        <EmptyState
          icone={<Plus className="h-6 w-6" aria-hidden="true" />}
          titulo="Nenhuma receita nesta competência"
          descricao={`Cadastre seu salário principal e recebimentos como personal trainer. As reservas de ${pctSalario}% e ${pctPersonal}% são calculadas automaticamente ao confirmar o recebimento.`}
          acao={
            <Button onClick={onNovaReceita}>
              Cadastrar primeira receita
            </Button>
          }
        />
      ) : (
        <Card className="divide-y divide-line-subtle p-0">
          {receitasMes.map((rec) => (
            <div
              key={rec.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-ink-primary">{rec.descricao}</p>
                  <Badge tone="neutral">
                    {rec.origem === 'salario'
                      ? 'Salário'
                      : rec.origem === 'personal'
                        ? 'Personal'
                        : 'Outra'}
                  </Badge>
                  <Badge tone={rec.situacao === 'recebida' ? 'positive' : 'warning'}>
                    {rec.situacao === 'recebida' ? 'Recebida' : 'Prevista'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Data: {formatarDataBR(rec.dataRecebimento ?? rec.dataPrevista)} · Reserva
                  ({rec.percentualReservaAplicado}%):{' '}
                  <strong className="tabular-money text-ink-primary">
                    {formatarMoedaBRL(rec.valorReservadoCentavos)}
                  </strong>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="tabular-money text-sm font-semibold text-semantic-positive">
                  +{formatarMoedaBRL(rec.valorCentavos)}
                </span>
                {rec.situacao === 'prevista' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void onConfirmarRecebimento(rec)}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Confirmar
                  </Button>
                )}
                <button
                  type="button"
                  aria-label={`Excluir ${rec.descricao}`}
                  onClick={() => void onExcluirReceita(rec)}
                  className="flex h-10 w-10 items-center justify-center rounded-control text-semantic-danger hover:bg-semantic-danger/10"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
