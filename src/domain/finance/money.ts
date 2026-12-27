import type { Centavos } from '@/domain/types/finance';

const formatadorBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Garante que um valor em centavos seja inteiro finito. */
function validarCentavos(valor: Centavos): Centavos {
  if (!Number.isSafeInteger(valor)) {
    throw new RangeError(`Valor monetário deve ser inteiro seguro em centavos: ${valor}`);
  }
  return valor;
}

/** Formata centavos inteiros no padrão brasileiro (ex.: 12345 -> "R$ 123,45"). */
export function formatarMoedaBRL(centavos: Centavos): string {
  const inteiro = validarCentavos(centavos);
  return formatadorBRL.format(inteiro / 100);
}

/** Converte reais (número ou string pt-BR) em centavos inteiros com arredondamento explícito. */
export function reaisParaCentavos(valor: number | string): Centavos {
  if (typeof valor === 'string') {
    const limpo = valor.trim().replace(/\./g, '').replace(',', '.');
    const numero = Number(limpo);
    if (!Number.isFinite(numero)) {
      throw new RangeError(`Valor monetário inválido: "${valor}"`);
    }
    return Math.round(numero * 100);
  }

  if (!Number.isFinite(valor)) {
    throw new RangeError(`Valor monetário inválido: ${valor}`);
  }
  return Math.round(valor * 100);
}

/**
 * Calcula percentual de um valor em centavos utilizando arredondamento half-up explícito.
 * Ex.: 10% de 300000 centavos (R$ 3.000,00) = 30000 centavos (R$ 300,00).
 */
export function calcularPercentualCentavos(
  baseCentavos: Centavos,
  percentual: number
): Centavos {
  const base = validarCentavos(baseCentavos);
  if (!Number.isFinite(percentual) || percentual < 0) {
    throw new RangeError(`Percentual inválido: ${percentual}`);
  }
  return Math.round((base * percentual) / 100);
}

/**
 * Divide uma compra em parcelas inteiras cuja soma corresponde exatamente ao total.
 * A diferença de arredondamento (resto em centavos) é distribuída nas primeiras parcelas.
 */
export function dividirParcelasExatas(
  totalCentavos: Centavos,
  quantidadeParcelas: number
): Centavos[] {
  const total = validarCentavos(totalCentavos);
  if (!Number.isInteger(quantidadeParcelas) || quantidadeParcelas < 1) {
    throw new RangeError(`Quantidade de parcelas inválida: ${quantidadeParcelas}`);
  }
  if (total < 0) {
    throw new RangeError('Total da compra não pode ser negativo.');
  }

  const valorBase = Math.floor(total / quantidadeParcelas);
  const resto = total - valorBase * quantidadeParcelas;

  return Array.from({ length: quantidadeParcelas }, (_, indice) =>
    indice < resto ? valorBase + 1 : valorBase
  );
}
