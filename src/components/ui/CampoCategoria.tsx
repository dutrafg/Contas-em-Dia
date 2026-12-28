import { useId } from 'react';
import type { Categoria } from '@/domain/types/finance';

interface CampoCategoriaProps {
  label?: string;
  categorias: Categoria[];
  value: string;
  onChange: (categoriaId: string) => void;
  /** IDs das categorias mais usadas para aparecerem primeiro como atalhos rápidos. */
  maisUsadasIds?: string[];
  /** Sugestão local baseada no histórico (sem IA). */
  sugestaoId?: string;
  disabled?: boolean;
}

export function CampoCategoria({
  label = 'Categoria',
  categorias,
  value,
  onChange,
  maisUsadasIds = [],
  sugestaoId,
  disabled = false,
}: CampoCategoriaProps) {
  const selectId = useId();

  // Ordena priorizando sugestão e mais usadas nos chips rápidos (até 6 chips)
  const ordenadas = [...categorias].sort((a, b) => {
    if (a.id === sugestaoId) return -1;
    if (b.id === sugestaoId) return 1;
    const idxA = maisUsadasIds.indexOf(a.id);
    const idxB = maisUsadasIds.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  const chips = ordenadas.slice(0, 6);
  const categoriaSugerida = sugestaoId
    ? categorias.find((c) => c.id === sugestaoId && c.id !== value)
    : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={selectId} className="block text-xs font-medium text-ink-secondary">
          {label}
        </label>
        {categoriaSugerida && (
          <button
            type="button"
            onClick={() => onChange(categoriaSugerida.id)}
            className="text-xs font-medium text-accent hover:underline"
          >
            Sugerida: {categoriaSugerida.nome}
          </button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorias rápidas">
          {chips.map((cat) => {
            const selecionada = cat.id === value;
            return (
              <button
                key={cat.id}
                type="button"
                disabled={disabled}
                aria-pressed={selecionada}
                onClick={() => onChange(cat.id)}
                className={`min-h-[40px] rounded-full border px-3 text-xs font-medium transition-colors ${
                  selecionada
                    ? 'border-accent bg-accent text-white'
                    : 'border-line-subtle bg-surface-canvas text-ink-primary hover:bg-surface-secondary'
                }`}
              >
                {cat.nome}
              </button>
            );
          })}
        </div>
      )}

      <select
        id={selectId}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[44px] w-full rounded-control border border-line-subtle bg-surface-canvas px-3 text-sm text-ink-primary focus:border-accent"
      >
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
    </div>
  );
}
