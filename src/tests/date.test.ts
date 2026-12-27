import { describe, expect, it } from 'vitest';
import {
  COMPETENCIA_INICIAL_2027,
  DATA_INICIO_EDICAO_2027,
  deslocarCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  obterCompetencia,
} from '@/domain/finance/date';

describe('Calendário civil brasileiro (sem deslocamento UTC)', () => {
  it('formata datas ISO em DD/MM/AAAA sem alterar o dia', () => {
    expect(formatarDataBR(DATA_INICIO_EDICAO_2027)).toBe('01/01/2027');
    expect(formatarDataBR('2027-12-31')).toBe('31/12/2027');
  });

  it('extrai e formata competências mensais corretamente', () => {
    expect(obterCompetencia('2027-01-01')).toBe(COMPETENCIA_INICIAL_2027);
    expect(formatarCompetenciaBR('2027-01')).toBe('Janeiro de 2027');
    expect(formatarCompetenciaBR('2027-12')).toBe('Dezembro de 2027');
  });

  it('desloca meses atravessando viradas de ano com exatidão', () => {
    expect(deslocarCompetencia('2027-12', 1)).toBe('2028-01');
    expect(deslocarCompetencia('2027-01', -1)).toBe('2026-12');
    expect(deslocarCompetencia('2027-01', 15)).toBe('2028-04');
  });
});
