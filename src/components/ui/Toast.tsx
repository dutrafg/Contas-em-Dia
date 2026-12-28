import { useCallback, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastContext, type TipoToast } from '@/components/ui/useToast';

interface MensagemToast {
  id: number;
  tipo: TipoToast;
  texto: string;
  acaoRotulo?: string;
  onAcao?: () => void;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [mensagens, setMensagens] = useState<MensagemToast[]>([]);

  const remover = useCallback((id: number) => {
    setMensagens((atual) => atual.filter((m) => m.id !== id));
  }, []);

  const notificar = useCallback(
    (
      texto: string,
      tipo: TipoToast = 'info',
      acao?: { rotulo: string; onClick: () => void }
    ) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setMensagens((atual) => [
        ...atual.slice(-2),
        { id, tipo, texto, acaoRotulo: acao?.rotulo, onAcao: acao?.onClick },
      ]);
      window.setTimeout(() => remover(id), acao ? 6500 : 3800);
    },
    [remover]
  );

  // Confirmações e ações ficam no fluxo da página; erros precisam permanecer visíveis sobre formulários abertos.
  const renderizar = (lista: MensagemToast[]) => (
    <>
      {lista.map((m) => (
        <div
          key={m.id}
          role="status"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-control border border-line-strong bg-surface-elevated px-4 py-3 text-sm text-ink-primary shadow-elevated"
        >
          <div className="flex items-center gap-2.5">
            {m.tipo === 'success' && (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-semantic-positive"
                aria-hidden="true"
              />
            )}
            {m.tipo === 'error' && (
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-semantic-danger"
                aria-hidden="true"
              />
            )}
            {m.tipo === 'info' && (
              <Info className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            )}
            <span>{m.texto}</span>
          </div>
          <div className="flex items-center gap-1">
            {m.acaoRotulo && m.onAcao && (
              <button
                type="button"
                onClick={() => {
                  m.onAcao?.();
                  remover(m.id);
                }}
                className="min-h-[36px] rounded-control px-2 text-xs font-semibold text-accent hover:bg-surface-secondary"
              >
                {m.acaoRotulo}
              </button>
            )}
            <button
              type="button"
              onClick={() => remover(m.id)}
              aria-label="Fechar aviso"
              className="flex h-8 w-8 items-center justify-center rounded-control text-ink-muted hover:bg-surface-secondary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </>
  );
  const avisos = mensagens.filter((m) => m.tipo !== 'error');
  const erros = mensagens.filter((m) => m.tipo === 'error');
  return (
    <ToastContext.Provider
      value={{
        notificar,
        avisos: avisos.length ? (
          <div aria-live="polite" className="flex flex-col gap-2 px-3 pt-3 md:px-6">
            {renderizar(avisos)}
          </div>
        ) : null,
      }}
    >
      {children}
      <div
        aria-live="assertive"
        className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2 md:bottom-6"
      >
        {renderizar(erros)}
      </div>
    </ToastContext.Provider>
  );
}
