import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
}

export function Modal({ aberto, titulo, onFechar, children }: ModalProps) {
  useEffect(() => {
    if (!aberto) return;
    const aoPressionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    window.addEventListener('keydown', aoPressionar);
    return () => window.removeEventListener('keydown', aoPressionar);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div className="max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1rem)] w-full overflow-y-auto rounded-t-card border border-line-subtle bg-surface-elevated p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 shadow-elevated sm:max-w-lg sm:rounded-card">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-line-subtle pb-3">
          <h2 className="text-base font-semibold text-ink-primary">{titulo}</h2>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar janela"
            className="flex h-11 w-11 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
