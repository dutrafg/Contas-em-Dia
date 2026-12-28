import { avaliarLimite, type AvaliacaoLimite } from '@/domain/finance/limites';
import type { Centavos, CompetenciaMensal, Despesa } from '@/domain/types/finance';

export const CATEGORIA_MERCADO_ID = 'cat-mercado';

interface GastoSemanal {
  semana: number;
  rotulo: string;
  totalCentavos: Centavos;
}

interface RankingEstabelecimento {
  estabelecimento: string;
  totalCentavos: Centavos;
  quantidade: number;
}

interface AnaliseMercado {
  avaliacao: AvaliacaoLimite;
  quantidadeCompras: number;
  mediaPorCompraCentavos: Centavos;
  gastosSemanais: GastoSemanal[];
  porEstabelecimento: RankingEstabelecimento[];
  projecaoFechamentoCentavos: Centavos | null;
  disponivelPorDiaRestanteCentavos: Centavos;
  disponivelPorSemanaRestanteCentavos: Centavos;
}

export function obterDiasNoMes(competencia: CompetenciaMensal): number {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return new Date(ano, mes, 0).getDate();
}

/** Separa gastos efetivos e compromissos do mês, usando a mesma data de corte em todas as telas. */
export function separarMercadoMes(
  despesas: Despesa[],
  competencia: CompetenciaMensal,
  referencia: string
) {
  const realizadas: Despesa[] = [];
  let previstoCentavos = 0;
  for (const d of despesas) {
    if (d.competencia !== competencia || d.categoriaId !== CATEGORIA_MERCADO_ID) continue;
    if (d.situacao === 'realizada' && d.data <= referencia) realizadas.push(d);
    else previstoCentavos += d.valorCentavos;
  }
  return {
    realizadas,
    realizadoCentavos: realizadas.reduce((s, d) => s + d.valorCentavos, 0),
    previstoCentavos,
  };
}

export function calcularAnaliseMercado(
  despesasMercadoMes: Despesa[],
  limiteCentavos: Centavos,
  competencia: CompetenciaMensal,
  diaReferencia: number
): AnaliseMercado {
  // B10: apenas despesas efetivamente realizadas entram na análise e projeção de mercado
  const { realizadas, realizadoCentavos: totalGastoCentavos } = separarMercadoMes(
    despesasMercadoMes,
    competencia,
    `${competencia}-${String(diaReferencia).padStart(2, '0')}`
  );
  const avaliacao = avaliarLimite(totalGastoCentavos, limiteCentavos);
  const quantidadeCompras = realizadas.length;
  const mediaPorCompraCentavos =
    quantidadeCompras > 0 ? Math.round(totalGastoCentavos / quantidadeCompras) : 0;

  const semanas = [0, 0, 0, 0, 0];
  const mapaEstabelecimentos = new Map<string, { total: Centavos; qtd: number }>();

  for (const despesa of realizadas) {
    const dia = Number(despesa.data.slice(8, 10));
    const idxSemana = Math.min(4, Math.max(0, Math.floor((dia - 1) / 7)));
    semanas[idxSemana] = (semanas[idxSemana] ?? 0) + despesa.valorCentavos;

    const nomeEstab = despesa.estabelecimento?.trim() || 'Não informado';
    const atual = mapaEstabelecimentos.get(nomeEstab) ?? { total: 0, qtd: 0 };
    atual.total += despesa.valorCentavos;
    atual.qtd += 1;
    mapaEstabelecimentos.set(nomeEstab, atual);
  }

  const gastosSemanais: GastoSemanal[] = semanas.map((total, idx) => ({
    semana: idx + 1,
    rotulo: `Semana ${idx + 1}`,
    totalCentavos: total,
  }));

  const porEstabelecimento: RankingEstabelecimento[] = Array.from(
    mapaEstabelecimentos.entries()
  )
    .map(([estabelecimento, dados]) => ({
      estabelecimento,
      totalCentavos: dados.total,
      quantidade: dados.qtd,
    }))
    .sort((a, b) => b.totalCentavos - a.totalCentavos);

  const diasNoMes = obterDiasNoMes(competencia);
  const diaBase = Number.isFinite(diaReferencia) ? Math.floor(diaReferencia) : 1;
  const diaSeguro = Math.max(1, Math.min(diaBase, diasNoMes));
  const diasRestantes = Math.max(1, diasNoMes - diaSeguro + 1);
  const semanasRestantes = Math.max(1, Math.ceil(diasRestantes / 7));

  // Evita projeções enganosas nos primeiros dias do mês ou com menos de 2 compras
  const projecaoFechamentoCentavos =
    diaSeguro >= 5 && quantidadeCompras >= 2
      ? Math.round((totalGastoCentavos / diaSeguro) * diasNoMes)
      : null;

  const restantePositivo = Math.max(0, avaliacao.restanteCentavos);
  const disponivelPorDiaRestanteCentavos =
    limiteCentavos > 0 ? Math.floor(restantePositivo / diasRestantes) : 0;
  const disponivelPorSemanaRestanteCentavos =
    limiteCentavos > 0 ? Math.floor(restantePositivo / semanasRestantes) : 0;

  return {
    avaliacao,
    quantidadeCompras,
    mediaPorCompraCentavos,
    gastosSemanais,
    porEstabelecimento,
    projecaoFechamentoCentavos,
    disponivelPorDiaRestanteCentavos,
    disponivelPorSemanaRestanteCentavos,
  };
}
