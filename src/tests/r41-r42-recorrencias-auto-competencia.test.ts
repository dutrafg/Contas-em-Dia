import { describe, expect, it } from 'vitest';
import {
  COMPETENCIA_INICIAL_2027,
  deslocarDiasCivil,
  hojeCivil,
} from '@/domain/finance/date';
import {
  gerarRecorrenciasMes,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';

describe('R41–R42 — Recorrências automáticas idempotentes e competência civil', () => {
  it('gera ocorrências previstas com clamp de dia (31 -> 28 em fev/2027) de forma idempotente', async () => {
    const testDb = new ContasDatabase(`ced_test_r41_${Date.now()}`);
    await inicializarBancoLocal(testDb);
    try {
      await salvarRecorrencia(
        {
          tipoRegistro: 'despesa',
          descricao: 'Aluguel mensal',
          valorCentavos: 180000,
          diaMes: 31,
          ativa: true,
          inicioCompetencia: '2027-01',
          categoriaId: 'cat-moradia',
          formaPagamento: 'pix',
        },
        undefined,
        testDb
      );

      const primeiraVez = await gerarRecorrenciasMes('2027-02', testDb);
      const segundaVez = await gerarRecorrenciasMes('2027-02', testDb);
      expect(primeiraVez).toBe(1);
      expect(segundaVez).toBe(0);

      const despesas = await testDb.despesas
        .where('competencia')
        .equals('2027-02')
        .toArray();
      expect(despesas).toHaveLength(1);
      expect(despesas[0]?.data).toBe('2027-02-28');
      expect(despesas[0]?.situacao).toBe('prevista');
    } finally {
      await testDb.delete();
    }
  });

  it('resolve competência inicial respeitando piso 2027-01 e deslocamento civil sem UTC', () => {
    const em2026 = hojeCivil(new Date(2026, 11, 28)).slice(0, 7);
    expect(em2026 > COMPETENCIA_INICIAL_2027 ? em2026 : COMPETENCIA_INICIAL_2027).toBe(
      '2027-01'
    );
    const emMar2027 = hojeCivil(new Date(2027, 2, 15)).slice(0, 7);
    expect(emMar2027 > COMPETENCIA_INICIAL_2027 ? emMar2027 : COMPETENCIA_INICIAL_2027).toBe(
      '2027-03'
    );
    expect(deslocarDiasCivil('2027-03-01', -1)).toBe('2027-02-28');
  });
});
