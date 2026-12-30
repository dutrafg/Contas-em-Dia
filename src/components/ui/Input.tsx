import { useId, type InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, id, className = '', ...rest }: InputProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;

  return (
    <div className="space-y-1">
      <label htmlFor={fieldId} className="block text-xs font-medium text-ink-secondary">
        {label}
      </label>
      <input
        id={fieldId}
        data-financeiro={
          /R\$|valor|limite|saldo|aporte/i.test(label) ? 'true' : undefined
        }
        aria-invalid={Boolean(error)}
        className={`min-h-[44px] w-full rounded-control border bg-surface-canvas px-3 text-sm text-ink-primary placeholder:text-ink-muted transition-colors ${
          error ? 'border-semantic-danger' : 'border-line-subtle focus:border-accent'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p role="alert" className="text-xs text-semantic-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}
