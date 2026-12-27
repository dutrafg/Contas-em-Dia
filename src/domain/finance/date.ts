import type { CompetenciaMensal, DataISO } from '@/domain/types/finance';

const MESES_PT_BR = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const PADRAO_DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const PADRAO_COMPETENCIA = /^(\d{4})-(\d{2})$/;

export const DATA_INICIO_EDICAO_2027: DataISO = '2027-01-01';
export const COMPETENCIA_INICIAL_2027: CompetenciaMensal = '2027-01';

/** Converte DataISO (YYYY-MM-DD) em DD/MM/AAAA sem passar por Date/UTC. */
export function formatarDataBR(dataIso: DataISO): string {
  const match = PADRAO_DATA_ISO.exec(dataIso);
  if (!match) {
    throw new RangeError(`Data ISO inválida: "${dataIso}"`);
  }
  const [, ano, mes, dia] = match;
  return `${dia}/${mes}/${ano}`;
}

/** Extrai a competência mensal (YYYY-MM) de uma DataISO. */
export function obterCompetencia(dataIso: DataISO): CompetenciaMensal {
  const match = PADRAO_DATA_ISO.exec(dataIso);
  if (!match) {
    throw new RangeError(`Data ISO inválida: "${dataIso}"`);
  }
  const civil = new Date(dataIso + 'T00:00:00Z');
  if (!Number.isFinite(civil.getTime()) || civil.toISOString().slice(0, 10) !== dataIso)
    throw new RangeError('Data civil inválida.');
  return `${match[1]}-${match[2]}`;
}

/** Formata competência YYYY-MM como "Janeiro de 2027". */
export function formatarCompetenciaBR(competencia: CompetenciaMensal): string {
  const match = PADRAO_COMPETENCIA.exec(competencia);
  if (!match) {
    throw new RangeError(`Competência inválida: "${competencia}"`);
  }
  const ano = Number(match[1]);
  const mesIndice = Number(match[2]) - 1;
  const nomeMes = MESES_PT_BR[mesIndice];
  if (!nomeMes) {
    throw new RangeError(`Mês inválido na competência: "${competencia}"`);
  }
  return `${nomeMes} de ${ano}`;
}

/** Avança ou retrocede meses em uma competência YYYY-MM sem usar timezone UTC. */
export function deslocarCompetencia(
  competencia: CompetenciaMensal,
  deltaMeses: number
): CompetenciaMensal {
  const match = PADRAO_COMPETENCIA.exec(competencia);
  if (!match) {
    throw new RangeError(`Competência inválida: "${competencia}"`);
  }
  const anoBase = Number(match[1]);
  const mesBase = Number(match[2]) - 1;
  const totalMeses = anoBase * 12 + mesBase + deltaMeses;
  const novoAno = Math.floor(totalMeses / 12);
  const novoMes = ((totalMeses % 12) + 12) % 12;
  return `${String(novoAno).padStart(4, '0')}-${String(novoMes + 1).padStart(2, '0')}`;
}

/** Data civil do dispositivo, sem conversão UTC. */
function hojeCivil(agora = new Date()): DataISO {
  return [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, '0'),
    String(agora.getDate()).padStart(2, '0'),
  ].join('-');
}

/** A competência futura não transforma lançamentos futuros em realizados. */
export function referenciaCompetencia(
  competencia: CompetenciaMensal,
  hoje = hojeCivil()
): DataISO {
  const fim = `${competencia}-${new Date(Number(competencia.slice(0, 4)), Number(competencia.slice(5)), 0).getDate()}`;
  return hoje < fim ? hoje : fim;
}

export function diaDecorridoCompetencia(
  competencia: CompetenciaMensal,
  referencia = referenciaCompetencia(competencia)
): number {
  return referencia < `${competencia}-01` ? 0 : Number(referencia.slice(8, 10));
}
