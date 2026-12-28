import type { Centavos } from '@/domain/types/finance';

/** Limite máximo seguro de valor monetário em centavos (R$ 999.999.999,99). */
export const MAX_CENTAVOS_SEGUROS = 99_999_999_999;

/** Limite unificado de parcelas para compras no cartão em formulário, motor e backup (A03). */
export const MAX_PARCELAS_CARTAO = 120;

const formatadorBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Padrões monetários pt-BR inequívocos (A07):
 * - Inteiro simples: "0", "123", "1234"
 * - Inteiro com separador de milhar pt-BR: "1.000", "1.234.567"
 * - Decimal com vírgula (1 ou 2 casas): "0,01", "1,2", "1,23", "1234,56"
 * - Milhar com ponto + decimal com vírgula: "1.234,56", "10.000,5"
 * Formatos ambíguos como "1.23" (ponto decimal em estilo americano) são rejeitados.
 */
const PADRAO_BRL_INTEIRO = /^(\d+)$/;
const PADRAO_BRL_MILHAR = /^(\d{1,3}(?:\.\d{3})+)$/;
const PADRAO_BRL_DECIMAL = /^(\d+),(\d{1,2})$/;
const PADRAO_BRL_MILHAR_DECIMAL = /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/;

/** Garante que um valor em centavos seja inteiro seguro. */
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

/**
 * Analisa texto monetário pt-BR sem lançar exceção, ideal para pré-visualização e validação de formulário.
 */
export function tentarConverterReaisParaCentavos(
  valor: string
): { ok: true; centavos: Centavos } | { ok: false; erro: string } {
  const bruto = valor.trim();
  if (!bruto) {
    return { ok: false, erro: 'Informe um valor monetário.' };
  }

  const semPrefixo = bruto.replace(/^R\$\s*/i, '').trim();
  if (!semPrefixo) {
    return { ok: false, erro: 'Informe um valor monetário.' };
  }

  if (semPrefixo.startsWith('-')) {
    return { ok: false, erro: 'Valor monetário não pode ser negativo.' };
  }

  let parteInteiraStr: string | undefined;
  let parteDecimalStr = '00';

  const matchMilharDec = PADRAO_BRL_MILHAR_DECIMAL.exec(semPrefixo);
  const matchDec = !matchMilharDec ? PADRAO_BRL_DECIMAL.exec(semPrefixo) : null;
  const matchMilhar =
    !matchMilharDec && !matchDec ? PADRAO_BRL_MILHAR.exec(semPrefixo) : null;
  const matchInteiro =
    !matchMilharDec && !matchDec && !matchMilhar
      ? PADRAO_BRL_INTEIRO.exec(semPrefixo)
      : null;

  if (matchMilharDec?.[1] && matchMilharDec[2]) {
    parteInteiraStr = matchMilharDec[1].replace(/\./g, '');
    parteDecimalStr = matchMilharDec[2].padEnd(2, '0');
  } else if (matchDec?.[1] && matchDec[2]) {
    parteInteiraStr = matchDec[1];
    parteDecimalStr = matchDec[2].padEnd(2, '0');
  } else if (matchMilhar?.[1]) {
    parteInteiraStr = matchMilhar[1].replace(/\./g, '');
  } else if (matchInteiro?.[1]) {
    parteInteiraStr = matchInteiro[1];
  } else {
    return {
      ok: false,
      erro: 'Formato inválido. Use padrão brasileiro com vírgula para centavos (ex.: 1.234,56 ou 1,23).',
    };
  }

  const reais = Number(parteInteiraStr);
  const centavosDecimais = Number(parteDecimalStr);
  if (!Number.isSafeInteger(reais) || !Number.isSafeInteger(centavosDecimais)) {
    return { ok: false, erro: 'Valor monetário excede o limite seguro.' };
  }

  const totalCentavos = reais * 100 + centavosDecimais;
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos > MAX_CENTAVOS_SEGUROS) {
    return {
      ok: false,
      erro: `Valor monetário excede o limite máximo permitido (${formatarMoedaBRL(MAX_CENTAVOS_SEGUROS)}).`,
    };
  }

  return { ok: true, centavos: totalCentavos };
}

/** Converte reais (número não negativo ou string pt-BR estrita) em centavos inteiros seguros. */
export function reaisParaCentavos(valor: number | string): Centavos {
  if (typeof valor === 'string') {
    const resultado = tentarConverterReaisParaCentavos(valor);
    if (!resultado.ok) {
      throw new RangeError(`${resultado.erro} Recebido: "${valor}"`);
    }
    return resultado.centavos;
  }

  if (!Number.isFinite(valor) || valor < 0) {
    throw new RangeError(`Valor monetário inválido: ${valor}`);
  }
  const centavos = Math.round(valor * 100);
  if (!Number.isSafeInteger(centavos) || centavos > MAX_CENTAVOS_SEGUROS) {
    throw new RangeError(`Valor monetário excede o limite seguro: ${valor}`);
  }
  return centavos;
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
 * Respeita o teto unificado MAX_PARCELAS_CARTAO (1..120).
 */
export function dividirParcelasExatas(
  totalCentavos: Centavos,
  quantidadeParcelas: number
): Centavos[] {
  const total = validarCentavos(totalCentavos);
  if (
    !Number.isInteger(quantidadeParcelas) ||
    quantidadeParcelas < 1 ||
    quantidadeParcelas > MAX_PARCELAS_CARTAO
  ) {
    throw new RangeError(
      `Quantidade de parcelas deve ser inteiro entre 1 e ${MAX_PARCELAS_CARTAO}: ${quantidadeParcelas}`
    );
  }
  if (total < 0 || total > MAX_CENTAVOS_SEGUROS) {
    throw new RangeError('Total da compra fora do intervalo permitido.');
  }

  const valorBase = Math.floor(total / quantidadeParcelas);
  const resto = total - valorBase * quantidadeParcelas;

  return Array.from({ length: quantidadeParcelas }, (_, indice) =>
    indice < resto ? valorBase + 1 : valorBase
  );
}
