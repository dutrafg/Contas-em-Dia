import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  /** Quando verdadeiro, solicita confirmação antes de fechar por Escape, clique fora ou botão X. */
  temAlteracoesNaoSalvas?: boolean;
  /** Largura máxima do diálogo em telas maiores. */
  tamanho?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}

const SELETOR_FOCAVEL =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SELETOR_CAMPO_FORMULARIO =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

const CLASSES_TAMANHO: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
};

function estaVisivel(el: HTMLElement): boolean {
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

export function Modal({
  aberto,
  titulo,
  onFechar,
  temAlteracoesNaoSalvas = false,
  tamanho = 'md',
  children,
}: ModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ultimoFocoRef = useRef<HTMLElement | null>(null);
  const onFecharRef = useRef(onFechar);
  const temAlteracoesRef = useRef(temAlteracoesNaoSalvas);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const [viewport, setViewport] = useState<{ top: number; height: number } | undefined>();
  const confirmandoDescarteRef = useRef(confirmandoDescarte);

  // Mantém referências estáveis sem reiniciar o efeito de foco durante a digitação (R36).
  onFecharRef.current = onFechar;
  temAlteracoesRef.current = temAlteracoesNaoSalvas;
  confirmandoDescarteRef.current = confirmandoDescarte;

  useEffect(() => {
    if (!aberto) {
      setConfirmandoDescarte(false);
      return;
    }

    ultimoFocoRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const container = containerRef.current;
    if (container) {
      const autoFoco = container.querySelector<HTMLElement>(
        '[data-autofocus]:not([disabled])'
      );
      const primeiroCampo = Array.from(
        container.querySelectorAll<HTMLElement>(SELETOR_CAMPO_FORMULARIO)
      ).find(estaVisivel);
      const primeiroFocavel = Array.from(
        container.querySelectorAll<HTMLElement>(SELETOR_FOCAVEL)
      ).find(estaVisivel);
      const alvo =
        (autoFoco && estaVisivel(autoFoco) ? autoFoco : null) ??
        primeiroCampo ??
        primeiroFocavel ??
        container;
      alvo.focus();
    }

    const aoPressionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmandoDescarteRef.current) {
          setConfirmandoDescarte(false);
          return;
        }
        if (temAlteracoesRef.current) {
          setConfirmandoDescarte(true);
          return;
        }
        onFecharRef.current();
        return;
      }

      if (e.key === 'Tab' && containerRef.current) {
        const focaveis = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(SELETOR_FOCAVEL)
        ).filter(estaVisivel);
        if (focaveis.length === 0) {
          e.preventDefault();
          return;
        }
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (!primeiro || !ultimo) return;

        const ativo = document.activeElement;
        if (!containerRef.current.contains(ativo)) {
          e.preventDefault();
          primeiro.focus();
          return;
        }

        if (e.shiftKey && (ativo === primeiro || ativo === containerRef.current)) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && ativo === ultimo) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    };

    window.addEventListener('keydown', aoPressionar);
    return () => {
      window.removeEventListener('keydown', aoPressionar);
      if (ultimoFocoRef.current && document.contains(ultimoFocoRef.current)) {
        ultimoFocoRef.current.focus();
      }
    };
  }, [aberto]);

  // O teclado no Android pode reduzir somente o viewport visual, não o layout.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!aberto || !vv) return;
    function atualizar() {
      if (!vv) return;
      setViewport(
        Math.abs(vv.scale - 1) < 0.01 &&
          (vv.height < window.innerHeight - 2 || vv.offsetTop > 0)
          ? { top: vv.offsetTop, height: vv.height }
          : undefined
      );
    }
    atualizar();
    vv.addEventListener('resize', atualizar);
    vv.addEventListener('scroll', atualizar);
    return () => {
      vv.removeEventListener('resize', atualizar);
      vv.removeEventListener('scroll', atualizar);
    };
  }, [aberto]);

  function tentarFechar() {
    if (temAlteracoesNaoSalvas) {
      setConfirmandoDescarte(true);
      return;
    }
    onFechar();
  }

  function confirmarDescarte() {
    setConfirmandoDescarte(false);
    onFechar();
  }

  if (!aberto) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      style={
        viewport
          ? { top: viewport.top, height: viewport.height, bottom: 'auto' }
          : undefined
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) tentarFechar();
      }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        className={`max-h-[calc(100%-env(safe-area-inset-top,0px)-1rem)] w-full overflow-y-auto rounded-t-card border border-line-subtle bg-surface-elevated p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-elevated focus:outline-none sm:rounded-card sm:p-5 ${CLASSES_TAMANHO[tamanho]}`}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-line-subtle pb-3">
          <h2 className="text-base font-semibold text-ink-primary">{titulo}</h2>
          <button
            type="button"
            onClick={tentarFechar}
            aria-label="Fechar janela"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors hover:bg-surface-secondary hover:text-ink-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {confirmandoDescarte && (
          <div
            role="alertdialog"
            aria-label="Confirmar descarte de alterações"
            className="mb-4 rounded-control border border-semantic-warning/40 bg-semantic-warning/10 p-3"
          >
            <p className="text-sm font-medium text-ink-primary">
              Descartar alterações não salvas?
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Os dados digitados neste formulário serão perdidos.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoDescarte(false)}
                className="min-h-[40px] rounded-control border border-line-subtle bg-surface-primary px-3 text-xs font-medium text-ink-primary hover:bg-surface-secondary"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={confirmarDescarte}
                className="min-h-[40px] rounded-control bg-semantic-danger px-3 text-xs font-medium text-white hover:opacity-90"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {children}
      </div>
    </div>
  );
}
