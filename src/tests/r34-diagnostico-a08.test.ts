import { describe, expect, it } from 'vitest';
import { executarDiagnostico } from '@/services/diagnosticoService';

describe('R34 — Central de Diagnóstico verificável e correção D09 (A08)', () => {
  it('executa modo auditoria completo incluindo D09 real de 1.000 despesas e regressões D19–D21', async () => {
    const rel = await executarDiagnostico('auditoria');
    const falhas = rel.itens.filter((i) => i.status !== 'PASS');
    expect(falhas).toEqual([]);
    expect(rel.resumo.fail).toBe(0);
    expect(rel.resumo.total).toBeGreaterThanOrEqual(21);
    expect(rel.ambiente).toBeDefined();

    const d09 = rel.itens.find((i) => i.id === 'D09');
    expect(d09?.status).toBe('PASS');
    expect(d09?.observado).toContain('1.000 despesas');

    for (const id of ['D19', 'D20', 'D21']) {
      const item = rel.itens.find((i) => i.id === id);
      expect(item?.status, `${id} deve passar`).toBe('PASS');
    }
  }, 30000);
});
