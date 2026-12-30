import { PiggyBank } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { calcularMetaInvestimento } from '@/domain/finance/metas';

export function MetaInvestimentoCard({
  meta,
  patrimonio,
  onAbrir,
}: {
  meta: ReturnType<typeof calcularMetaInvestimento>;
  patrimonio: number;
  onAbrir?: () => void;
}) {
  return (
    <Card className="ced-goal space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-ink-muted">Patrimônio acumulado</p>
          <p className="tabular-money mt-1 text-2xl font-semibold">
            {formatarMoedaBRL(patrimonio)}
          </p>
        </div>
        <PiggyBank className="h-6 w-6 shrink-0 text-accent" aria-hidden="true" />
      </div>
      <div className="border-t border-line-subtle pt-2">
        <div className="flex flex-wrap justify-between gap-1 text-sm">
          <h2 className="font-semibold">Meta mensal de investimento</h2>
          <span>
            {meta.metaPrevista > 0 ? `${meta.progresso}%` : 'Sem meta registrada'}
          </span>
        </div>
        <div className="my-2 flex flex-wrap justify-between gap-1 text-xs text-ink-secondary">
          <span>{formatarMoedaBRL(meta.aplicado)} aportado</span>
          <span>{formatarMoedaBRL(meta.metaPrevista)} meta prevista</span>
        </div>
        <ProgressBar
          percentual={meta.progresso}
          tone={meta.metaPrevista > 0 && meta.progresso >= 100 ? 'positive' : 'info'}
          rotuloAcessivel="Meta mensal de investimento"
        />
        <p className="mt-2 text-xs text-ink-muted">
          Falta investir neste mês: {formatarMoedaBRL(meta.pendente)}.
        </p>
        {onAbrir && (
          <button
            type="button"
            className="mt-1 min-h-[44px] text-sm font-semibold text-accent"
            onClick={onAbrir}
          >
            Ver investimentos
          </button>
        )}
      </div>
    </Card>
  );
}
