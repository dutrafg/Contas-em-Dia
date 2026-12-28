import { tentarConverterReaisParaCentavos } from '@/domain/finance/money';
import type { FormaPagamento } from '@/domain/types/finance';

export const FORMAS_PAGAMENTO_OPCOES: ReadonlyArray<{
  id: FormaPagamento;
  rotulo: string;
}> = [
  { id: 'pix', rotulo: 'Pix' },
  { id: 'debito', rotulo: 'Débito' },
  { id: 'credito', rotulo: 'Crédito' },
  { id: 'dinheiro', rotulo: 'Dinheiro' },
  { id: 'boleto', rotulo: 'Boleto' },
  { id: 'transferencia', rotulo: 'Transferência' },
];

export function validarTextoDinheiro(
  valor: string,
  opcoes?: { permitirZero?: boolean; obrigatorio?: boolean }
): string | undefined {
  const bruto = valor.trim();
  if (!bruto) {
    return opcoes?.obrigatorio ? 'Informe um valor.' : undefined;
  }
  const res = tentarConverterReaisParaCentavos(bruto);
  if (!res.ok) {
    if (bruto.includes('.') && !bruto.includes(',')) {
      return 'Use vírgula para centavos (ex.: 12,50).';
    }
    return res.erro;
  }
  if (!opcoes?.permitirZero && res.centavos === 0) {
    return 'Informe um valor maior que R$ 0,00.';
  }
  return undefined;
}
