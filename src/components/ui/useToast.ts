import { createContext, useContext, type ReactNode } from 'react';

export type TipoToast = 'success' | 'error' | 'info';

interface ToastContextValue {
  avisos: ReactNode;
  notificar: (
    texto: string,
    tipo?: TipoToast,
    acao?: { rotulo: string; onClick: () => void }
  ) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast deve ser usado dentro de ToastProvider.');
  }
  return ctx;
}
