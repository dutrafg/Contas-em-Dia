import type { montarAgendaMensal } from '@/domain/finance/estatisticas';
type Item = ReturnType<typeof montarAgendaMensal>[number];

/** Organiza compromissos da agenda, preservando valores e estados do motor. */
export function agruparProximasContas(agenda: Item[], ref: string) {
  const fim = new Date(ref + 'T00:00:00Z');
  fim.setUTCDate(fim.getUTCDate() + 7);
  const limite = fim.toISOString().slice(0, 10);
  const grupos: { titulo: string; itens: Item[] }[] = [
    { titulo: 'Atrasadas', itens: [] },
    { titulo: 'Hoje e próximos 7 dias', itens: [] },
    { titulo: 'Futuras', itens: [] },
  ];
  for (const item of agenda) {
    if (item.tipo === 'receita' || !['pendente', 'atrasado'].includes(item.status))
      continue;
    grupos[
      item.status === 'atrasado' || item.data < ref ? 0 : item.data <= limite ? 1 : 2
    ]!.itens.push(item);
  }
  grupos.forEach((g) => g.itens.sort((a, b) => a.data.localeCompare(b.data)));
  return grupos;
}

/** Agrupa compras realizadas por categoria sem somar pagamentos de faturas. */
export function categoriasPainel(
  orcamentos: ReadonlyArray<{
    categoria: { id: string; nome: string };
    realizado: number;
  }>
) {
  const categorias = orcamentos
    .filter((o) => o.realizado > 0)
    .map((o) => ({ nome: o.categoria.nome, id: o.categoria.id, valor: o.realizado }))
    .sort((a, b) => b.valor - a.valor);
  const total = categorias.reduce((s, c) => s + c.valor, 0);
  const principais = categorias.slice(0, 5);
  if (categorias.length > 5)
    principais.push({
      nome: 'Demais categorias',
      id: 'demais',
      valor: categorias.slice(5).reduce((s, c) => s + c.valor, 0),
    });
  return { total, categorias: principais };
}

/** Guia derivado de registros reais; nenhuma gravação automática. */
export function etapasIniciais(receitas: number, fixas: number, meta: number) {
  return [receitas > 0, fixas > 0, meta > 0];
}

/** Registra apenas eventos fixos de interface, sem dados sensíveis. */
export function eventoPainel(
  evento:
    'guia-receita' | 'guia-contas' | 'guia-meta' | 'projecao' | 'agenda' | 'categorias'
) {
  // eslint-disable-next-line no-console -- telemetria local sem informações financeiras.
  console.debug('[Painel]', evento);
}
