const CHAVE_BARRA = 'ced_barra_lateral_v1';

/** Em desktop, começa expandida; tablets priorizam espaço. Preferências explícitas têm precedência. */
export function lerBarraRecolhida(armazenamento?: Pick<Storage, 'getItem'>): boolean {
  try {
    const valor = (armazenamento ?? localStorage).getItem(CHAVE_BARRA);
    if (valor === 'expandida' || valor === 'recolhida') return valor === 'recolhida';
    return (
      typeof window === 'undefined' || !window.matchMedia?.('(min-width: 1024px)').matches
    );
  } catch {
    return true;
  }
}

/** Persiste apenas a preferência visual, sem interferir no banco financeiro. */
export function salvarBarraRecolhida(
  recolhida: boolean,
  armazenamento?: Pick<Storage, 'setItem'>
): boolean {
  try {
    (armazenamento ?? localStorage).setItem(
      CHAVE_BARRA,
      recolhida ? 'recolhida' : 'expandida'
    );
    return true;
  } catch {
    return false;
  }
}
