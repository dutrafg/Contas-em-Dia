import type { ButtonHTMLAttributes, ReactNode } from 'react';

type VarianteBotao = 'primary' | 'secondary' | 'ghost' | 'danger';
type TamanhoBotao = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: VarianteBotao;
  size?: TamanhoBotao;
  children: ReactNode;
}

const ESTILOS_VARIANTE: Record<VarianteBotao, string> = {
  primary:
    'ced-primary-action bg-accent text-white hover:bg-accent-hover disabled:opacity-50',
  secondary:
    'border border-line-strong bg-surface-primary text-ink-primary hover:bg-surface-secondary disabled:opacity-50',
  ghost: 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary',
  danger: 'bg-semantic-danger text-white hover:opacity-90 disabled:opacity-50',
};

const ESTILOS_TAMANHO: Record<TamanhoBotao, string> = {
  sm: 'min-h-[36px] px-3 text-xs',
  md: 'min-h-[44px] px-4 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors ${ESTILOS_VARIANTE[variant]} ${ESTILOS_TAMANHO[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
