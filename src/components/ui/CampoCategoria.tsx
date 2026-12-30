import { useId, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { visualCategoria } from './categoriaVisual';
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
  const [expandido, setExpandido] = useState(false);
  // O seletor visual usa a mesma alteração do select nativo.
  function escolher(id: string) {
    // eslint-disable-next-line no-console -- somente evento de interface, sem descrição ou valor.
    console.debug('[Categorias]', 'selecionada');
    onChange(id);
  }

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

  const chips = expandido ? ordenadas : ordenadas.slice(0, 4);
  const categoriaSugerida = sugestaoId
    ? categorias.find((c) => c.id === sugestaoId && c.id !== value)
    : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={selectId}
          className="block text-xs font-medium text-ink-secondary"
        >
          {label}
        </label>
        {categoriaSugerida && (
          <button
            type="button"
            onClick={() => escolher(categoriaSugerida.id)}
            className="text-xs font-medium text-accent hover:underline"
          >
            Sugerida: {categoriaSugerida.nome}
          </button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="space-y-2">
          <div className="ced-category-grid" role="group" aria-label="Categorias rápidas">
            {chips.map((cat) => {
              const selecionada = cat.id === value;
              const { Icone, cor } = visualCategoria(cat.icone, cat.cor);
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selecionada}
                  onClick={() => escolher(cat.id)}
                  className="ced-category-tile"
                  style={{ '--category-color': cor } as CSSProperties}
                >
                  <span className="ced-category-icon" aria-hidden="true">
                    <Icone size={25} strokeWidth={2.1} />
                    {selecionada && (
                      <span className="ced-category-check">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="ced-category-label">{cat.nome}</span>
                </button>
              );
            })}
          </div>
          {ordenadas.length > 4 && (
            <button
              type="button"
              className="ced-category-expand"
              disabled={disabled}
              aria-expanded={expandido}
              onClick={() => setExpandido((v) => !v)}
            >
              {expandido ? 'Mostrar menos' : 'Todas as categorias'}{' '}
              {expandido ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          )}
        </div>
      )}

      <select
        id={selectId}
        disabled={disabled}
        value={value}
        onChange={(e) => escolher(e.target.value)}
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
