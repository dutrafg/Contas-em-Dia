const CHAVE_BARRA = 'ced_barra_lateral_v1';

/** A barra começa recolhida; armazenamento bloqueado nunca impede a navegação. */
export function lerBarraRecolhida(armazenamento?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (armazenamento ?? localStorage).getItem(CHAVE_BARRA) !== 'expandida';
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
