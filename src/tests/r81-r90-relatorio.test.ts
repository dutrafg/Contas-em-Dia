import { describe, it, expect } from 'vitest';
import {
  verificarProjecaoR90,
  verificarFaturaAntecipadaR90,
  verificarCreditoR90,
  verificarEmergenciaR90,
} from '@/services/verificacoesR90';

describe('Regressões do relatório independente R80', () => {
  it('R81: projeção não multiplica despesas fixas e faturas', async () => {
    expect((await verificarProjecaoR90()).observado).toContain('295.000c');
  });
  it('R82: preserva mês da compra mesmo com fatura paga', async () => {
    expect((await verificarFaturaAntecipadaR90()).observado).toContain('5.000c');
  });
  it('R83: aplica crédito de estorno sem duplicidade e respeita corte', async () => {
    expect((await verificarCreditoR90()).observado).toContain('quitado');
  });
  it('R84: transferências externas sem receita falsa e backup restaurável', async () => {
    expect((await verificarEmergenciaR90()).observado).toContain('receitas zero');
  });
});
