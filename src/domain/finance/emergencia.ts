import type {
  Centavos,
  CompetenciaMensal,
  DataISO,
  Emergencia,
} from '@/domain/types/finance';

interface ResumoEmergencia {
  retiradasMes: number;
  retiradasAno: number;
  totalUtilizadoCentavos: Centavos;
  totalRepostoCentavos: Centavos;
  valorPendenteReposicaoCentavos: Centavos;
  principaisMotivos: Array<{
    motivo: string;
    quantidade: number;
    totalCentavos: Centavos;
  }>;
}

/**
 * Consolida o uso da reserva de emergência separando-a do patrimônio de 2027
 * e sem contabilizar retiradas externas como salário ou receita profissional.
 */
export function resumirEmergencias(
  emergencias: Emergencia[],
  competencia: CompetenciaMensal
): ResumoEmergencia {
  const ano = competencia.slice(0, 4);
  let retiradasMes = 0;
  let retiradasAno = 0;
  let totalUtilizadoCentavos = 0;
  let totalRepostoCentavos = 0;

  const mapaMotivos = new Map<string, { quantidade: number; totalCentavos: Centavos }>();

  for (const item of emergencias) {
    if (item.competencia === competencia) retiradasMes += 1;
    if (item.competencia.startsWith(ano)) retiradasAno += 1;

    totalUtilizadoCentavos += item.valorRetiradoCentavos;
    totalRepostoCentavos += item.valorRepostoCentavos;

    const chave = item.motivo.trim() || 'Não especificado';
    const atual = mapaMotivos.get(chave) ?? { quantidade: 0, totalCentavos: 0 };
    atual.quantidade += 1;
    atual.totalCentavos += item.valorRetiradoCentavos;
    mapaMotivos.set(chave, atual);
  }

  const principaisMotivos = Array.from(mapaMotivos.entries())
    .map(([motivo, dados]) => ({ motivo, ...dados }))
    .sort((a, b) => b.totalCentavos - a.totalCentavos)
    .slice(0, 5);

  return {
    retiradasMes,
    retiradasAno,
    totalUtilizadoCentavos,
    totalRepostoCentavos,
    valorPendenteReposicaoCentavos: Math.max(
      0,
      totalUtilizadoCentavos - totalRepostoCentavos
    ),
    principaisMotivos,
  };
}

/** Transferências declaradas da reserva externa, sem gerar receita nem aporte artificial. */
export function movimentacaoCaixaEmergencia(
  emergencias: Emergencia[],
  inicio: DataISO,
  fim: DataISO
) {
  let entradas = 0;
  let saidas = 0;
  for (const e of emergencias) {
    if (e.origemReserva !== 'externa_pre_2027' || !e.transferidaAoCaixa) continue;
    if (e.dataRetirada >= inicio && e.dataRetirada <= fim)
      entradas += e.valorRetiradoCentavos;
    for (const r of e.reposicoesCaixa ?? []) {
      if (r.data >= inicio && r.data <= fim) saidas += r.valorCentavos;
    }
  }
  return { entradas, saidas, liquido: entradas - saidas };
}
