import { describe, expect, it } from 'vitest';
import { validarTextoDinheiro } from '@/domain/finance/formHelpers';
import { reaisParaCentavos, tentarConverterReaisParaCentavos } from '@/domain/finance/money';

describe('R37 — Validação monetária estrita pt-BR e mensagens contextuais', () => {
  it('aceita entradas pt-BR inequívocas e converte corretamente para centavos', () => {
    expect(reaisParaCentavos('12,5')).toBe(1250);
    expect(reaisParaCentavos('12,50')).toBe(1250);
    expect(reaisParaCentavos('1.000')).toBe(100000);
    expect(reaisParaCentavos('1.234,56')).toBe(123456);
    expect(validarTextoDinheiro('12,5')).toBeUndefined();
    expect(validarTextoDinheiro('1.234,56')).toBeUndefined();
  });

  it('rejeita ponto decimal ambíguo (12.5) com orientação clara para vírgula', () => {
    const res = tentarConverterReaisParaCentavos('12.5');
    expect(res.ok).toBe(false);
    const msg = validarTextoDinheiro('12.5');
    expect(msg).toBeDefined();
    expect(msg?.toLowerCase()).toContain('vírgula');
  });

  it('rejeita zero (quando não permitido), negativos e valores excessivos', () => {
    expect(validarTextoDinheiro('0')).toContain('maior que');
    expect(validarTextoDinheiro('0', { permitirZero: true })).toBeUndefined();
    expect(validarTextoDinheiro('-10,00')).toContain('negativo');
    expect(validarTextoDinheiro('12,345')).toBeDefined();
    expect(validarTextoDinheiro('999999999999999')).toBeDefined();
  });
});
