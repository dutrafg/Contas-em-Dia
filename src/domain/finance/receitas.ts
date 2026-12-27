import { calcularPercentualCentavos } from '@/domain/finance/money';
import type {
  Aporte,
  Centavos,
  ConfiguracaoSistema,
  OrigemReceita,
  Receita,
  Reserva,
  SituacaoReceita,
} from '@/domain/types/finance';

export function obterPercentualReservaPadrao(
  origem: OrigemReceita,
  configuracao: Pick<
    ConfiguracaoSistema,
    'percentualReservaSalario' | 'percentualReservaPersonal'
  >
): number {
  if (origem === 'salario') return configuracao.percentualReservaSalario;
  if (origem === 'personal') return configuracao.percentualReservaPersonal;
  return 0;
}

/**
 * Calcula a reserva obrigatória.
 * Regra Seção 5: a reserva incide somente sobre recebimentos efetivamente confirmados.
 */
export function calcularReservaReceita(
  valorCentavos: Centavos,
  percentualReserva: number,
  situacao: SituacaoReceita
): Centavos {
  if (situacao !== 'recebida' || percentualReserva <= 0) return 0;
  return calcularPercentualCentavos(valorCentavos, percentualReserva);
}

interface ResumoReceitas {
  totalRecebidoCentavos: Centavos;
  totalPrevistoCentavos: Centavos;
  totalPendenteCentavos: Centavos;
  reservaSalarioCentavos: Centavos;
  reservaPersonalCentavos: Centavos;
  reservaObrigatoriaTotalCentavos: Centavos;
  aportesRealizadosCentavos: Centavos;
  reservaPendenteCentavos: Centavos;
  percentualCumprimento: number;
  diferencaConciliacaoCentavos: Centavos;
}

export function resumirReceitasCompetencia(
  receitas: Receita[],
  reservas: Reserva[],
  aportes: Aporte[]
): ResumoReceitas {
  let totalRecebidoCentavos = 0;
  let totalPrevistoCentavos = 0;
  let totalPendenteCentavos = 0;
  let reservaSalarioCentavos = 0;
  let reservaPersonalCentavos = 0;

  for (const receita of receitas) {
    totalPrevistoCentavos += receita.valorCentavos;
    if (receita.situacao === 'recebida') {
      totalRecebidoCentavos += receita.valorCentavos;
      if (receita.origem === 'salario') {
        reservaSalarioCentavos += receita.valorReservadoCentavos;
      } else if (receita.origem === 'personal') {
        reservaPersonalCentavos += receita.valorReservadoCentavos;
      }
    } else {
      totalPendenteCentavos += receita.valorCentavos;
    }
  }

  const reservaObrigatoriaTotalCentavos = reservas.reduce(
    (acc, item) => acc + item.valorObrigatorioCentavos,
    0
  );
  const aportesRealizadosCentavos = aportes.reduce(
    (acc, item) => acc + item.valorCentavos,
    0
  );
  const reservaPendenteCentavos = Math.max(
    0,
    reservaObrigatoriaTotalCentavos - aportesRealizadosCentavos
  );
  const percentualCumprimento =
    reservaObrigatoriaTotalCentavos > 0
      ? Math.round((aportesRealizadosCentavos / reservaObrigatoriaTotalCentavos) * 100)
      : aportesRealizadosCentavos > 0
        ? 100
        : 0;

  // Diferença para conciliação quando receitas históricas são editadas sem alterar aportes reais
  const somaReservasReceitas = reservaSalarioCentavos + reservaPersonalCentavos;
  const diferencaConciliacaoCentavos =
    somaReservasReceitas - reservaObrigatoriaTotalCentavos;

  return {
    totalRecebidoCentavos,
    totalPrevistoCentavos,
    totalPendenteCentavos,
    reservaSalarioCentavos,
    reservaPersonalCentavos,
    reservaObrigatoriaTotalCentavos,
    aportesRealizadosCentavos,
    reservaPendenteCentavos,
    percentualCumprimento,
    diferencaConciliacaoCentavos,
  };
}
