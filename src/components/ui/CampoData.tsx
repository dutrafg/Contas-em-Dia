import { useId, useState } from 'react';
import {
  DATA_INICIO_EDICAO_2027,
  deslocarDiasCivil,
  estaNaEdicaoAtual,
  formatarDataBR,
  hojeCivil,
} from '@/domain/finance/date';
import type { DataISO } from '@/domain/types/finance';

interface CampoDataProps {
  label?: string;
  value: DataISO;
  onChange: (data: DataISO) => void;
  error?: string;
  mostrarAtalhos?: boolean;
  required?: boolean;
  disabled?: boolean;
  id?: string;
}

export function CampoData({
  label = 'Data',
  value,
  onChange,
  error,
  mostrarAtalhos = true,
  required = true,
  disabled = false,
  id,
}: CampoDataProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const feedbackId = `${fieldId}-feedback`;

  const hoje = hojeCivil();
  const hojeValido = hoje >= DATA_INICIO_EDICAO_2027 ? hoje : DATA_INICIO_EDICAO_2027;
  const ontemBruto = deslocarDiasCivil(hojeValido, -1);
  const ontemValido = ontemBruto >= DATA_INICIO_EDICAO_2027 ? ontemBruto : null;

  const [mostrarInputPersonalizado, setMostrarInputPersonalizado] = useState(
    () => !mostrarAtalhos || (value !== hojeValido && value !== ontemValido)
  );

  const erroData =
    error ??
    (value && !estaNaEdicaoAtual(value)
      ? `A data deve ser a partir de ${formatarDataBR(DATA_INICIO_EDICAO_2027)}.`
      : undefined);

  return (
    <div className="space-y-1.5">
      <label htmlFor={fieldId} className="block text-xs font-medium text-ink-secondary">
        {label}
      </label>

      {mostrarAtalhos && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Atalhos de data">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={value === hojeValido && !mostrarInputPersonalizado}
            onClick={() => {
              onChange(hojeValido);
              setMostrarInputPersonalizado(false);
            }}
            className={`min-h-[40px] rounded-control border px-3 text-xs font-medium transition-colors ${
              value === hojeValido && !mostrarInputPersonalizado
                ? 'border-accent bg-accent text-white'
                : 'border-line-subtle bg-surface-canvas text-ink-secondary hover:bg-surface-secondary'
            }`}
          >
            {hoje >= DATA_INICIO_EDICAO_2027 ? 'Hoje' : 'Início 2027'}
          </button>

          {ontemValido && (
            <button
              type="button"
              disabled={disabled}
              aria-pressed={value === ontemValido && !mostrarInputPersonalizado}
              onClick={() => {
                onChange(ontemValido);
                setMostrarInputPersonalizado(false);
              }}
              className={`min-h-[40px] rounded-control border px-3 text-xs font-medium transition-colors ${
                value === ontemValido && !mostrarInputPersonalizado
                  ? 'border-accent bg-accent text-white'
                  : 'border-line-subtle bg-surface-canvas text-ink-secondary hover:bg-surface-secondary'
              }`}
            >
              Ontem
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            aria-pressed={mostrarInputPersonalizado}
            onClick={() => setMostrarInputPersonalizado(true)}
            className={`min-h-[40px] rounded-control border px-3 text-xs font-medium transition-colors ${
              mostrarInputPersonalizado
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-line-subtle bg-surface-canvas text-ink-secondary hover:bg-surface-secondary'
            }`}
          >
            Outra data
          </button>
        </div>
      )}

      {(!mostrarAtalhos || mostrarInputPersonalizado) && (
        <input
          id={fieldId}
          type="date"
          min={DATA_INICIO_EDICAO_2027}
          required={required}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(erroData)}
          aria-describedby={erroData ? feedbackId : undefined}
          className={`min-h-[44px] w-full rounded-control border bg-surface-canvas px-3 text-sm text-ink-primary transition-colors ${
            erroData ? 'border-semantic-danger' : 'border-line-subtle focus:border-accent'
          }`}
        />
      )}

      {mostrarAtalhos && !mostrarInputPersonalizado && (
        <input id={fieldId} type="hidden" value={value} readOnly />
      )}

      {erroData && (
        <p id={feedbackId} role="alert" className="text-xs text-semantic-danger">
          {erroData}
        </p>
      )}
    </div>
  );
}
