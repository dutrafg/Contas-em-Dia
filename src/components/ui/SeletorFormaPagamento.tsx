import { FORMAS_PAGAMENTO_OPCOES } from '@/domain/finance/formHelpers';
import type { FormaPagamento } from '@/domain/types/finance';

interface SeletorFormaPagamentoProps {
  label?: string;
  value: FormaPagamento;
  onChange: (forma: FormaPagamento) => void;
  disabled?: boolean;
}

export function SeletorFormaPagamento({
  label = 'Forma de pagamento',
  value,
  onChange,
  disabled = false,
}: SeletorFormaPagamentoProps) {
  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-medium text-ink-secondary">{label}</span>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={label}>
        {FORMAS_PAGAMENTO_OPCOES.map((fp) => {
          const ativa = fp.id === value;
          return (
            <button
              key={fp.id}
              type="button"
              disabled={disabled}
              aria-pressed={ativa}
              onClick={() => onChange(fp.id)}
              className={`min-h-[42px] rounded-control border px-2 text-xs font-medium transition-colors ${
                ativa
                  ? 'border-accent bg-accent text-white'
                  : 'border-line-subtle bg-surface-canvas text-ink-primary hover:bg-surface-secondary'
              }`}
            >
              {fp.rotulo}
            </button>
          );
        })}
      </div>
    </div>
  );
}
