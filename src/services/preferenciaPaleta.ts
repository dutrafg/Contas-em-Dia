const CHAVE_PALETA = 'ced_paleta_v1';

export const PALETAS = [
  { id: 'petroleo', nome: 'Petróleo', inicio: '#103640', fim: '#219a98' },
  { id: 'oceano', nome: 'Oceano', inicio: '#172f51', fim: '#487fc5' },
  { id: 'floresta', nome: 'Floresta', inicio: '#203c30', fim: '#4aa56c' },
  { id: 'ameixa', nome: 'Ameixa', inicio: '#382b50', fim: '#9869bd' },
  { id: 'terracota', nome: 'Terracota', inicio: '#482f2b', fim: '#c47c59' },
] as const;
export type Paleta = (typeof PALETAS)[number]['id'];

/** Recupera somente preferências aceitas; valores inválidos não afetam o tema. */
export function lerPaleta(armazenamento?: Pick<Storage, 'getItem'>): Paleta {
  try {
    const valor = (armazenamento ?? localStorage).getItem(CHAVE_PALETA);
    return PALETAS.find((p) => p.id === valor)?.id ?? 'petroleo';
  } catch {
    return 'petroleo';
  }
}

/** Salva a preferência localmente, sem dependência do banco ou dos backups financeiros. */
export function salvarPaleta(
  paleta: Paleta,
  armazenamento?: Pick<Storage, 'setItem'>
): boolean {
  try {
    if (!PALETAS.some((p) => p.id === paleta)) return false;
    (armazenamento ?? localStorage).setItem(CHAVE_PALETA, paleta);
    return true;
  } catch {
    return false;
  }
}
