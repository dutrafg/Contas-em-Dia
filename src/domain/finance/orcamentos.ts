import { avaliarLimite } from './limites';
import { CATEGORIA_MERCADO_ID } from './mercado';
import type {
  Categoria,
  Despesa,
  Orcamento,
  CompetenciaMensal,
  DataISO,
} from '@/domain/types/finance';

/** Mercado sempre usa a mesma chave do controle dedicado; compatibilidade de leitura para backups antigos. */
export function limiteCategoria(
  orcamentos: Orcamento[],
  competencia: CompetenciaMensal,
  categoriaId: string
): number {
  const atual = orcamentos.filter((o) => o.competencia === competencia);
  if (categoriaId === CATEGORIA_MERCADO_ID) {
    return (
      atual.find((o) => o.escopo === 'mercado' && !o.referenciaId)?.limiteCentavos ??
      atual.find((o) => o.escopo === 'categoria' && o.referenciaId === categoriaId)
        ?.limiteCentavos ??
      0
    );
  }
  return (
    atual.find((o) => o.escopo === 'categoria' && o.referenciaId === categoriaId)
      ?.limiteCentavos ?? 0
  );
}

/** Perspectiva compra: despesas espelhadas de cartão já representam o valor líquido da compra. Não somar parcelas/faturas. */
export function resumirOrcamentos(
  categorias: Categoria[],
  despesas: Despesa[],
  orcamentos: Orcamento[],
  competencia: CompetenciaMensal,
  ref: DataISO
) {
  const totais = new Map<string, { realizado: number; previsto: number }>();
  for (const d of despesas) {
    if (d.competencia !== competencia) continue;
    const total = totais.get(d.categoriaId) ?? { realizado: 0, previsto: 0 };
    if (d.situacao === 'realizada' && d.data <= ref) total.realizado += d.valorCentavos;
    else total.previsto += d.valorCentavos;
    totais.set(d.categoriaId, total);
  }
  return categorias
    .filter(
      (c) =>
        !c.arquivada ||
        totais.has(c.id) ||
        limiteCategoria(orcamentos, competencia, c.id) > 0
    )
    .map((categoria) => {
      const total = totais.get(categoria.id) ?? { realizado: 0, previsto: 0 };
      return {
        categoria,
        ...total,
        avaliacao: avaliarLimite(
          total.realizado,
          limiteCategoria(orcamentos, competencia, categoria.id)
        ),
      };
    });
}
