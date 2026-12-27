import type { ReactNode } from 'react';

export type TomSemantico = 'neutral' | 'info' | 'positive' | 'warning' | 'caution' | 'danger';

interface BadgeProps {
  tone?: TomSemantico;
  children: ReactNode;
  className?: string;
}

const ESTILOS_TOM: Record<TomSemantico, string> = {
  neutral: 'bg-surface-secondary text-ink-secondary',
  info: 'bg-accent/10 text-accent',
  positive: 'bg-semantic-positive/15 text-semantic-positive',
  warning: 'bg-semantic-warning/15 text-semantic-warning',
  caution: 'bg-semantic-caution/15 text-semantic-caution',
  danger: 'bg-semantic-danger/15 text-semantic-danger',
};

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-medium ${ESTILOS_TOM[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
