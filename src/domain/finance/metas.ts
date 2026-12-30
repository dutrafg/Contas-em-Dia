import { calcularPercentualCentavos } from './money';
import type { Aporte, Receita, DataISO, CompetenciaMensal } from '@/domain/types/finance';

/** Meta baseada nos percentuais históricos; previsão nunca é receita recebida. */
export function calcularMetaInvestimento(
  receitas: Receita[],
  aportes: Aporte[],
  competencia: CompetenciaMensal,
  ref: DataISO,
  anual = false
) {
  const periodo = anual ? competencia.slice(0, 4) : competencia;
  const rec = receitas.filter((r) => r.competencia.startsWith(periodo));
  const recebidas = rec.filter(
    (r) => r.situacao === 'recebida' && (r.dataRecebimento ?? r.dataPrevista) <= ref
  );
  const metaConfirmada = recebidas.reduce(
    (s, r) =>
      s + calcularPercentualCentavos(r.valorCentavos, r.percentualReservaAplicado),
    0
  );
  const metaPrevista = rec.reduce(
    (s, r) =>
      s + calcularPercentualCentavos(r.valorCentavos, r.percentualReservaAplicado),
    0
  );
  const aplicado = aportes
    .filter((a) => a.competencia.startsWith(periodo) && a.data <= ref)
    .reduce((s, a) => s + a.valorCentavos, 0);
  const recebido = recebidas.reduce((s, r) => s + r.valorCentavos, 0);
  return {
    metaConfirmada,
    metaPrevista,
    aplicado,
    recebido,
    pendente: Math.max(0, metaConfirmada - aplicado),
    progresso: metaPrevista > 0 ? Math.round((aplicado / metaPrevista) * 100) : 0,
    taxaGuardada: recebido > 0 ? Math.round((aplicado / recebido) * 1000) / 10 : null,
  };
}
