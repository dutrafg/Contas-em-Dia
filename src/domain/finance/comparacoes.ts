import { deslocarCompetencia } from './date';
import { obterDiasNoMes } from './mercado';
import { valorLiquidoParcela } from './cartoes';
import type {
  Aporte,
  Despesa,
  Receita,
  ParcelaCartao,
  DataISO,
  CompetenciaMensal,
} from '@/domain/types/finance';

interface BaseComparacao {
  receitas: Receita[];
  despesas: Despesa[];
  aportes: Aporte[];
  parcelasCartao: ParcelaCartao[];
}
interface Agregado {
  receitas: number;
  despesas: number;
  aportes: number;
  registros: number;
  categorias: Map<string, number>;
}
function vazio(): Agregado {
  return { receitas: 0, despesas: 0, aportes: 0, registros: 0, categorias: new Map() };
}

/** Compara somente datas equivalentes, sem somar o espelho de compra com suas parcelas. */
export function calcularComparacoes(
  base: BaseComparacao,
  competencia: CompetenciaMensal,
  ref: DataISO
) {
  const anterior = deslocarCompetencia(competencia, -1),
    anteriorAno = deslocarCompetencia(competencia, -12);
  const ano = competencia.slice(0, 4),
    anoAnterior = anteriorAno.slice(0, 4);
  const dia = ref < `${competencia}-01` ? 0 : Number(ref.slice(8));
  const mesCompleto = dia === obterDiasNoMes(competencia);
  const limite = (comp: string) =>
    `${comp}-${String(mesCompleto ? obterDiasNoMes(comp) : Math.min(dia, obterDiasNoMes(comp))).padStart(2, '0')}`;
  const inicioTrimestre = deslocarCompetencia(
    competencia,
    -((Number(competencia.slice(5)) - 1) % 3)
  );
  const inicioTrimestreAnterior = deslocarCompetencia(inicioTrimestre, -3);
  const fimTrimestreAnterior = deslocarCompetencia(competencia, -3);
  const grupos = {
    mes: vazio(),
    anterior: vazio(),
    ano: vazio(),
    anoAnterior: vazio(),
    trimestre: vazio(),
    trimestreAnterior: vazio(),
  };
  function chaves(data: string): (keyof typeof grupos)[] {
    if (data < '2027-01-01' || data > ref || dia === 0) return [];
    const comp = data.slice(0, 7),
      resultado: (keyof typeof grupos)[] = [];
    if (comp === competencia && data <= limite(competencia)) resultado.push('mes');
    if (comp === anterior && data <= limite(anterior)) resultado.push('anterior');
    if (comp >= inicioTrimestre && data <= limite(competencia))
      resultado.push('trimestre');
    if (comp >= inicioTrimestreAnterior && data <= limite(fimTrimestreAnterior))
      resultado.push('trimestreAnterior');
    if (data.startsWith(ano) && data <= limite(competencia)) resultado.push('ano');
    if (data.startsWith(anoAnterior) && data <= limite(anteriorAno))
      resultado.push('anoAnterior');
    return resultado;
  }
  for (const r of base.receitas)
    if (r.situacao === 'recebida')
      for (const k of chaves(r.dataRecebimento ?? r.dataPrevista)) {
        grupos[k].receitas += r.valorCentavos;
        grupos[k].registros++;
      }
  for (const d of base.despesas)
    if (d.situacao === 'realizada')
      for (const k of chaves(d.data)) {
        const g = grupos[k];
        g.despesas += d.valorCentavos;
        g.registros++;
        g.categorias.set(
          d.categoriaId,
          (g.categorias.get(d.categoriaId) ?? 0) + d.valorCentavos
        );
      }
  for (const a of base.aportes)
    for (const k of chaves(a.data)) {
      grupos[k].aportes += a.valorCentavos;
      grupos[k].registros++;
    }
  const variacoes =
    grupos.mes.registros > 0 && grupos.anterior.registros > 0
      ? [
          ...new Set([
            ...grupos.mes.categorias.keys(),
            ...grupos.anterior.categorias.keys(),
          ]),
        ]
          .map((id) => ({
            id,
            atual: grupos.mes.categorias.get(id) ?? 0,
            anterior: grupos.anterior.categorias.get(id) ?? 0,
            diferenca:
              (grupos.mes.categorias.get(id) ?? 0) -
              (grupos.anterior.categorias.get(id) ?? 0),
          }))
          .sort((a, b) => Math.abs(b.diferenca) - Math.abs(a.diferenca))
      : [];
  const futuras = base.parcelasCartao
    .filter((p) => p.competencia > competencia && !p.estornada)
    .reduce((s, p) => s + valorLiquidoParcela(p), 0);
  return { grupos, variacoes, futuras, anterior, anteriorAno, mesCompleto, dia };
}
