import { describe, expect, it } from 'vitest';
import {
  calcularPercentualCentavos,
  dividirParcelasExatas,
  formatarMoedaBRL,
  reaisParaCentavos,
} from '@/domain/finance/money';

describe('Motor monetário (centavos inteiros)', () => {
  it('formata valores em BRL respeitando separadores brasileiros', () => {
    expect(formatarMoedaBRL(0)).toMatch(/R\$\s*0,00/);
    expect(formatarMoedaBRL(300000)).toMatch(/R\$\s*3\.000,00/);
    expect(formatarMoedaBRL(-12550)).toMatch(/-R\$\s*125,50/);
  });

  it('converte reais (número e string pt-BR) em centavos inteiros', () => {
    expect(reaisParaCentavos(19.99)).toBe(1999);
    expect(reaisParaCentavos('1.234,56')).toBe(123456);
    expect(reaisParaCentavos('0,01')).toBe(1);
  });

  it('calcula reservas obrigatórias de 10% (salário) e 30% (personal)', () => {
    expect(calcularPercentualCentavos(300000, 10)).toBe(30000);
    expect(calcularPercentualCentavos(50000, 30)).toBe(15000);
    expect(calcularPercentualCentavos(333, 10)).toBe(33);
    expect(calcularPercentualCentavos(335, 10)).toBe(34);
  });

  it('divide parcelamentos cuja soma corresponde exatamente ao total da compra', () => {
    const parcelas3 = dividirParcelasExatas(10000, 3);
    expect(parcelas3).toEqual([3334, 3333, 3333]);
    expect(parcelas3.reduce((acc, v) => acc + v, 0)).toBe(10000);

    // Garante que parcelamentos acima de 12 meses não sejam limitados artificialmente
    const parcelas18 = dividirParcelasExatas(100000, 18);
    expect(parcelas18).toHaveLength(18);
    expect(parcelas18.reduce((acc, v) => acc + v, 0)).toBe(100000);
  });

  it('rejeita valores não inteiros ou inválidos', () => {
    expect(() => formatarMoedaBRL(10.5)).toThrow(RangeError);
    expect(() => dividirParcelasExatas(1000, 0)).toThrow(RangeError);
  });
});
