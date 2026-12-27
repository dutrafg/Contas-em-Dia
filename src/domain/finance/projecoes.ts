import { obterDiasNoMes } from '@/domain/finance/mercado';
import type { Centavos, CompetenciaMensal } from '@/domain/types/finance';

interface EntradaProjecaoMensal {
  competencia: CompetenciaMensal;
  diaReferencia: number;
  receitasConfirmadasCentavos: Centavos;
  receitasPrevistasPendentesCentavos: Centavos;
  reservasObrigatoriasCentavos: Centavos;
  despesasRealizadasCentavos: Centavos;
  despesasPrevistasPendentesCentavos: Centavos;
  quantidadeDespesasRealizadas: number;
  limiteTotalMensalCentavos?: Centavos;
  saldoLivreAtualCentavos?: Centavos;
  reservasPrevistasCentavos?: Centavos;
}

interface ResultadoProjecaoMensal {
  confiavel: boolean;
  motivoBaixaConfianca?: string;
  ritmoMedioDiarioCentavos: Centavos;
  projecaoFechamentoDespesasCentavos: Centavos | null;
  possivelExcessoOrcamentoCentavos: Centavos;
  saldoRestantePorDiaCentavos: Centavos;
  saldoProjetadoCentavos: Centavos;
}

/**
 * Motor transparente e auditável de projeções mensais (sem IA).
 * Diferencia valores confirmados de estimativas e evita previsões distorcidas nos primeiros dias.
 */
export function calcularProjecaoMensal(
  entrada: EntradaProjecaoMensal
): ResultadoProjecaoMensal {
  const diasNoMes = obterDiasNoMes(entrada.competencia);
  const diaSeguro = Math.max(1, Math.min(entrada.diaReferencia, diasNoMes));
  const diasRestantes = Math.max(1, diasNoMes - diaSeguro + 1);

  const ritmoMedioDiarioCentavos = Math.round(
    entrada.despesasRealizadasCentavos / diaSeguro
  );

  const confiavel = diaSeguro >= 5 && entrada.quantidadeDespesasRealizadas >= 2;
  const motivoBaixaConfianca = confiavel
    ? undefined
    : 'Aguardando ao menos 5 dias no mês e 2 despesas realizadas para projetar com segurança.';

  const projecaoFechamentoDespesasCentavos = confiavel
    ? Math.round((entrada.despesasRealizadasCentavos / diaSeguro) * diasNoMes)
    : null;

  const totalReceitasConsideradas =
    entrada.receitasConfirmadasCentavos + entrada.receitasPrevistasPendentesCentavos;
  const despesasBaseProjetadas = Math.max(
    projecaoFechamentoDespesasCentavos ?? 0,
    entrada.despesasRealizadasCentavos + entrada.despesasPrevistasPendentesCentavos
  );

  const saldoProjetadoCentavos =
    entrada.saldoLivreAtualCentavos !== undefined
      ? entrada.saldoLivreAtualCentavos +
        entrada.receitasPrevistasPendentesCentavos -
        (entrada.reservasPrevistasCentavos ?? 0) -
        (despesasBaseProjetadas - entrada.despesasRealizadasCentavos)
      : totalReceitasConsideradas -
        entrada.reservasObrigatoriasCentavos -
        despesasBaseProjetadas;

  const saldoLivreAtual =
    entrada.saldoLivreAtualCentavos ??
    entrada.receitasConfirmadasCentavos -
      entrada.reservasObrigatoriasCentavos -
      entrada.despesasRealizadasCentavos;
  const saldoRestantePorDiaCentavos = Math.floor(saldoLivreAtual / diasRestantes);

  const limite = entrada.limiteTotalMensalCentavos ?? 0;
  const possivelExcessoOrcamentoCentavos =
    limite > 0 && projecaoFechamentoDespesasCentavos !== null
      ? Math.max(0, projecaoFechamentoDespesasCentavos - limite)
      : 0;

  return {
    confiavel,
    motivoBaixaConfianca,
    ritmoMedioDiarioCentavos,
    projecaoFechamentoDespesasCentavos,
    possivelExcessoOrcamentoCentavos,
    saldoRestantePorDiaCentavos,
    saldoProjetadoCentavos,
  };
}
