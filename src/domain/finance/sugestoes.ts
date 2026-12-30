import type { Despesa, Receita } from '@/domain/types/finance';
const normalizar = (s: string | undefined) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
/** Sugestão determinística por frequência e recência de descrições/estabelecimentos. */
export function sugerirCategoria(
  despesas: Despesa[],
  descricao: string,
  estabelecimento: string
): string | undefined {
  const desc = normalizar(descricao),
    est = normalizar(estabelecimento);
  if (desc.length < 3 && est.length < 3) return undefined;
  const pontos = new Map<string, { pontos: number; data: string }>();
  for (const d of despesas) {
    const dd = normalizar(d.descricao),
      ee = normalizar(d.estabelecimento);
    const peso =
      (desc.length >= 3 ? (dd === desc ? 4 : dd.includes(desc) ? 1 : 0) : 0) +
      (est.length >= 3 ? (ee === est ? 5 : ee.includes(est) ? 2 : 0) : 0);
    if (!peso) continue;
    const v = pontos.get(d.categoriaId) ?? { pontos: 0, data: '' };
    v.pontos += peso;
    if (d.data > v.data) v.data = d.data;
    pontos.set(d.categoriaId, v);
  }
  return [...pontos].sort(
    (a, b) =>
      b[1].pontos - a[1].pontos ||
      b[1].data.localeCompare(a[1].data) ||
      a[0].localeCompare(b[0])
  )[0]?.[0];
}
/** Exige revisão humana de coincidências exatas, sem bloquear compras legitimamente iguais. */
export function existeLancamentoSemelhante(
  base: { receitas: Receita[]; despesas: Despesa[] },
  entrada: {
    modo: 'receita' | 'despesa';
    descricao: string;
    valor: number;
    data: string;
    categoriaId?: string;
    forma?: string;
    cartaoId?: string;
    origem?: string;
  }
): boolean {
  const nome = normalizar(entrada.descricao);
  if (entrada.modo === 'receita')
    return base.receitas.some(
      (r) =>
        normalizar(r.descricao) === nome &&
        r.valorCentavos === entrada.valor &&
        (r.dataRecebimento ?? r.dataPrevista) === entrada.data &&
        r.origem === entrada.origem
    );
  return base.despesas.some(
    (d) =>
      normalizar(d.descricao.replace(/ \(\d+x\)$/, '')) === nome &&
      d.valorCentavos === entrada.valor &&
      d.data === entrada.data &&
      d.categoriaId === entrada.categoriaId &&
      d.formaPagamento === entrada.forma &&
      (!entrada.cartaoId || d.cartaoId === entrada.cartaoId)
  );
}
