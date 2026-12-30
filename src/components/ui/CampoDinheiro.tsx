import { useId } from 'react';
import { validarTextoDinheiro } from '@/domain/finance/formHelpers';

interface CampoDinheiroProps {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  permitirZero?: boolean;
  destaque?: boolean;
  autoFoco?: boolean;
  id?: string;
  /** Quando verdadeiro, exibe erro contextual ao sair do campo ou quando houver erro externo. */
  validarAoDigitar?: boolean;
}

export function CampoDinheiro({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder = '0,00',
  required = false,
  disabled = false,
  permitirZero = false,
  destaque = false,
  autoFoco = false,
  id,
  validarAoDigitar = true,
}: CampoDinheiroProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const feedbackId = `${fieldId}-feedback`;

  const erroCalculado =
    error ??
    (validarAoDigitar && value.trim().length > 0
      ? validarTextoDinheiro(value, { permitirZero, obrigatorio: required })
      : undefined);

  return (
    <div className="space-y-1">
      <label htmlFor={fieldId} className="block text-xs font-medium text-ink-secondary">
        {label}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-3 select-none font-medium text-ink-muted ${
            destaque ? 'text-base' : 'text-sm'
          }`}
        >
          R$
        </span>
        <input
          id={fieldId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          required={required}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          data-autofocus={autoFoco ? 'true' : undefined}
          aria-invalid={Boolean(erroCalculado)}
          aria-describedby={erroCalculado || hint ? feedbackId : undefined}
          className={`tabular-money w-full rounded-control border bg-surface-canvas pl-10 pr-3 text-ink-primary placeholder:text-ink-muted transition-colors ${
            destaque
              ? 'ced-amount min-h-[52px] text-xl font-semibold'
              : 'min-h-[44px] text-sm'
          } ${
            erroCalculado
              ? 'border-semantic-danger focus:border-semantic-danger'
              : 'border-line-subtle focus:border-accent'
          }`}
        />
      </div>
      {erroCalculado ? (
        <p id={feedbackId} role="alert" className="text-xs text-semantic-danger">
          {erroCalculado}
        </p>
      ) : hint ? (
        <p id={feedbackId} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
