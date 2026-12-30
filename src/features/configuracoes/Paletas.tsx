import { useState, type CSSProperties } from 'react';
import { useToast } from '@/components/ui/useToast';
import {
  lerPaleta,
  PALETAS,
  salvarPaleta,
  type Paleta,
} from '@/services/preferenciaPaleta';

/** A aparência é independente das entidades financeiras e funciona offline. */
export function Paletas() {
  const [paleta, setPaleta] = useState<Paleta>(
    () =>
      PALETAS.find((p) => p.id === document.documentElement.dataset.cedPalette)?.id ??
      lerPaleta()
  );
  const { notificar } = useToast();

  // Mesmo com armazenamento bloqueado, a escolha vale durante a sessão.
  function escolher(id: Paleta) {
    setPaleta(id);
    document.documentElement.dataset.cedPalette = id;
    if (!salvarPaleta(id)) {
      console.warn('[Aparência] Armazenamento da preferência indisponível.');
      notificar('Paleta disponível apenas nesta sessão.', 'info');
    }
  }

  return (
    <div className="ced-palettes">
      <h3>Paleta de cores</h3>
      <p>Escolha a identidade visual. Compatível com os temas claro e escuro.</p>
      <div className="ced-palette-list" role="group" aria-label="Paleta de cores">
        {PALETAS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="ced-palette"
            aria-pressed={paleta === p.id}
            onClick={() => escolher(p.id)}
          >
            <span
              className="ced-swatch"
              aria-hidden="true"
              style={{ '--sw1': p.inicio, '--sw2': p.fim } as CSSProperties}
            />
            <span>{p.nome}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
