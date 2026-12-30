import { formatarMoedaBRL } from '@/domain/finance/money';
const CHAVE = 'ced_ocultar_valores_v1';
let ocultar = false;
/** Preferência exclusivamente visual, sem alterar os dados nem o formatador do domínio. */
export function lerPrivacidade(): boolean {
  try {
    return localStorage.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}
export function aplicarPrivacidade(valor: boolean, persistir = false): boolean {
  ocultar = valor;
  if (typeof document !== 'undefined')
    document.documentElement.dataset.privacidade = valor ? 'oculta' : 'visivel';
  if (!persistir) return true;
  try {
    localStorage.setItem(CHAVE, valor ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}
/** Usar apenas na interface; backups e relatórios usam formato monetário original. */
export function formatarValorVisivel(centavos: number): string {
  return ocultar ? 'R$ ••••' : formatarMoedaBRL(centavos);
}
