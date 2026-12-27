import type { TomSemantico } from '@/components/ui/Badge';
import type { Centavos } from '@/domain/types/finance';

export type EstadoLimite =
  | 'sem_limite'
  | 'dentro'
  | 'atencao'
  | 'proximo'
  | 'atingido'
  | 'excedido';

export interface AvaliacaoLimite {
  gastoCentavos: Centavos;
  limiteCentavos: Centavos;
  restanteCentavos: Centavos;
  percentual: number;
  estado: EstadoLimite;
  rotulo: string;
  tom: TomSemantico;
}

/**
 * Classifica o uso de um limite conforme faixas exatas da Seção 16:
 * - Até 74%: dentro do orçamento (verde)
 * - 75% a 89%: atenção (amarelo)
 * - 90% a 99%: próximo do limite (laranja)
 * - 100%: limite atingido (vermelho)
 * - Acima de 100%: limite excedido (vermelho)
 */
export function avaliarLimite(
  gastoCentavos: Centavos,
  limiteCentavos: Centavos
): AvaliacaoLimite {
  if (limiteCentavos <= 0) {
    return {
      gastoCentavos,
      limiteCentavos: 0,
      restanteCentavos: 0,
      percentual: 0,
      estado: 'sem_limite',
      rotulo: 'Sem limite configurado',
      tom: 'neutral',
    };
  }

  const percentualExato = (gastoCentavos / limiteCentavos) * 100;
  const percentual = Math.round(percentualExato * 10) / 10;
  const restanteCentavos = limiteCentavos - gastoCentavos;

  if (gastoCentavos > limiteCentavos) {
    return {
      gastoCentavos,
      limiteCentavos,
      restanteCentavos,
      percentual,
      estado: 'excedido',
      rotulo: 'Limite excedido',
      tom: 'danger',
    };
  }

  if (gastoCentavos === limiteCentavos) {
    return {
      gastoCentavos,
      limiteCentavos,
      restanteCentavos: 0,
      percentual: 100,
      estado: 'atingido',
      rotulo: 'Limite atingido',
      tom: 'danger',
    };
  }

  if (percentualExato >= 90) {
    return {
      gastoCentavos,
      limiteCentavos,
      restanteCentavos,
      percentual,
      estado: 'proximo',
      rotulo: 'Próximo do limite',
      tom: 'caution',
    };
  }

  if (percentualExato >= 75) {
    return {
      gastoCentavos,
      limiteCentavos,
      restanteCentavos,
      percentual,
      estado: 'atencao',
      rotulo: 'Atenção',
      tom: 'warning',
    };
  }

  return {
    gastoCentavos,
    limiteCentavos,
    restanteCentavos,
    percentual,
    estado: 'dentro',
    rotulo: 'Dentro do orçamento',
    tom: 'positive',
  };
}

/** Simula o impacto de uma nova compra antes da confirmação sem bloquear o lançamento. */
export function simularImpactoLimite(
  gastoAtualCentavos: Centavos,
  novaDespesaCentavos: Centavos,
  limiteCentavos: Centavos
): AvaliacaoLimite {
  return avaliarLimite(gastoAtualCentavos + Math.max(0, novaDespesaCentavos), limiteCentavos);
}
