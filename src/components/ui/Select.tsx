import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  children: ReactNode;
}

export function Select({
  label,
  error,
  id,
  className = '',
  children,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;

  return (
    <div className="space-y-1">
      <label htmlFor={fieldId} className="block text-xs font-medium text-ink-secondary">
        {label}
      </label>
      <select
        id={fieldId}
        aria-invalid={Boolean(error)}
        className={`min-h-[44px] w-full rounded-control border bg-surface-canvas px-3 text-sm text-ink-primary transition-colors ${
          error ? 'border-semantic-danger' : 'border-line-subtle focus:border-accent'
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error && (
        <p role="alert" className="text-xs text-semantic-danger">
          {error}
        </p>
      )}
    </div>
  );
}
