import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';

interface EmptyStateProps {
  icone: ReactNode;
  titulo: string;
  descricao: string;
  acao?: ReactNode;
}

export function EmptyState({ icone, titulo, descricao, acao }: EmptyStateProps) {
  return (
    <Card className="p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-card bg-surface-secondary text-ink-secondary">
        {icone}
      </div>
      <h3 className="mt-3 text-base font-semibold text-ink-primary">{titulo}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{descricao}</p>
      {acao && <div className="mt-4 flex justify-center">{acao}</div>}
    </Card>
  );
}
