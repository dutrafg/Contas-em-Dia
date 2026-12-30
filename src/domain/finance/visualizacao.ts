import type { Despesa, Receita, DataISO } from '@/domain/types/finance';

/** Lista de operações efetivamente registradas até o corte, sem misturar uma compra com o pagamento da fatura. */
export function movimentacoesRecentes(
  receitas: Receita[],
  despesas: Despesa[],
  competencia: string,
  corte: DataISO
) {
  return [
    ...receitas
      .filter(
        (r) =>
          r.competencia === competencia &&
          r.situacao === 'recebida' &&
          (r.dataRecebimento ?? r.dataPrevista) <= corte
      )
      .map((r) => ({
        id: r.id,
        data: r.dataRecebimento ?? r.dataPrevista,
        descricao: r.descricao,
        centavos: r.valorCentavos,
        tipo: 'receitas' as const,
      })),
    ...despesas
      .filter(
        (d) =>
          d.competencia === competencia && d.situacao === 'realizada' && d.data <= corte
      )
      .map((d) => ({
        id: d.id,
        data: d.data,
        descricao: d.descricao,
        centavos: d.valorCentavos,
        tipo: 'despesas' as const,
      })),
  ]
    .sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id))
    .slice(0, 5);
}

/** Normaliza somente a pesquisa visual, sem modificar o texto armazenado. */
export function normalizarPesquisa(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

/** Subtotais da lista filtrada completa, independentemente da paginação visual. */
export function subtotaisRegistros(despesas: Despesa[]) {
  const porDia = new Map<string, number>();
  let total = 0;
  for (const d of despesas) {
    porDia.set(d.data, (porDia.get(d.data) ?? 0) + d.valorCentavos);
    total += d.valorCentavos;
  }
  return { porDia, total };
}
