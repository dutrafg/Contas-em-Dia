import { describe, it, expect } from 'vitest';
import {
  verificarFechamentoR100,
  verificarCdbLegadoR100,
  verificarResetR100,
} from '@/services/verificacoesR90';

describe('R91–R100: auditoria de integridade', () => {
  it('corte financeiro e percentuais históricos', async () => {
    expect((await verificarFechamentoR100()).observado).toContain('95.000c');
  });
  it('CDB legado exclusivamente por conciliação', async () => {
    expect((await verificarCdbLegadoR100()).observado).toContain('123.456c');
  });
  it('reset transacional e backup recuperável', async () => {
    expect((await verificarResetR100()).observado).toContain('backup recuperado');
  });
});
