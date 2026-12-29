import type { AbaRegistros, DestinoNavegacao, PrefillLancamentoRapido } from './useApp';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';

/** Sugere o formulário coerente com a tela, mantendo todos os tipos selecionáveis. */
export function sugerirLancamento(
  destino: DestinoNavegacao,
  aba: AbaRegistros
): PrefillLancamentoRapido {
  if (destino === 'investimentos') return { modo: 'investir' };
  if (destino === 'cartoes') return { modo: 'despesa', formaPagamento: 'credito' };
  if (destino === 'registros') {
    if (aba === 'receitas') return { modo: 'receita' };
    if (aba === 'mercado') return { modo: 'despesa', categoriaId: CATEGORIA_MERCADO_ID };
  }
  return { modo: 'despesa' };
}
