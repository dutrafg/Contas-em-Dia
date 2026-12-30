import type { TomSemantico } from '@/components/ui/Badge';

interface ProgressBarProps {
  percentual: number;
  tone?: TomSemantico;
  rotuloAcessivel: string;
}

const COR_BARRA: Record<TomSemantico, string> = {
  neutral: 'bg-semantic-neutral',
  info: 'bg-accent',
  positive: 'bg-semantic-positive',
  warning: 'bg-semantic-warning',
  caution: 'bg-semantic-caution',
  danger: 'bg-semantic-danger',
};

export function ProgressBar({
  percentual,
  tone = 'info',
  rotuloAcessivel,
}: ProgressBarProps) {
  const limitado = Math.max(0, Math.min(100, percentual));

  return (
    <div
      role="progressbar"
      aria-label={rotuloAcessivel}
      aria-valuenow={Math.round(limitado)}
      aria-valuetext={`${Math.round(percentual)}%`}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-secondary"
    >
      <div
        className={`h-full rounded-pill transition-all ${COR_BARRA[tone]}`}
        style={{ width: `${limitado}%` }}
      />
    </div>
  );
}
