import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import {
  exportarBackupJson,
  exportarLancamentosCsv,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';
import { executarDiagnostico } from '@/services/diagnosticoService';

describe('Backup, restauração, diagnóstico e volume (R09–R10)', () => {
  it('exporta JSON/CSV, valida integridade e restaura atomicamente gerando backup preventivo', async () => {
    const origem = criarBancoIsolado(`bkp_orig_${Date.now()}`);
    const destino = criarBancoIsolado(`bkp_dest_${Date.now()}`);

    try {
      await inicializarBancoLocal(origem);
      await inicializarBancoLocal(destino);

      await criarDespesa(
        {
          descricao: 'Feira semanal',
          valorCentavos: 12500,
          categoriaId: CATEGORIA_MERCADO_ID,
          data: '2027-01-08',
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        origem
      );

      const json = await exportarBackupJson(origem);
      const validacao = validarBackupJson(json);
      expect(validacao.valido).toBe(true);
      expect(validacao.totais?.despesas).toBe(1);

      const csv = await exportarLancamentosCsv(origem);
      expect(csv).toContain('Feira semanal');
      expect(csv).toContain('-125,00');

      const { backupPreventivoJson } = await restaurarBackupSeguro(json, destino);
      expect(validarBackupJson(backupPreventivoJson).valido).toBe(true);
      expect(await destino.despesas.count()).toBe(1);
    } finally {
      await origem.delete();
      await destino.delete();
    }
  });

  it('executa Central de Diagnóstico em modo auditoria com 0 falhas', async () => {
    const relatorio = await executarDiagnostico('auditoria');
    expect(relatorio.resumo.fail).toBe(0);
    expect(relatorio.resumo.pass).toBe(relatorio.resumo.total);
    expect(relatorio.resumo.total).toBeGreaterThanOrEqual(9);
  });

  it('suporta carga sintética isolada de 100, 1.000 e 10.000 registros', async () => {
    const banco = criarBancoIsolado(`vol_${Date.now()}`);
    try {
      await inicializarBancoLocal(banco);
      const agora = new Date().toISOString();

      for (const lote of [100, 1000, 10000]) {
        await banco.despesas.clear();
        const registros = Array.from({ length: lote }, (_, i) => ({
          id: `vol-${lote}-${i}`,
          descricao: `Registro volume ${i}`,
          valorCentavos: 1000 + (i % 500),
          categoriaId: CATEGORIA_MERCADO_ID,
          data: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`,
          competencia: '2027-01',
          formaPagamento: 'pix' as const,
          tipo: 'variavel' as const,
          situacao: 'realizada' as const,
          criadoEm: agora,
          atualizadoEm: agora,
        }));

        await banco.despesas.bulkAdd(registros);
        const contagem = await banco.despesas
          .where('competencia')
          .equals('2027-01')
          .count();
        expect(contagem).toBe(lote);
      }
    } finally {
      await banco.delete();
    }
  }, 20000);
});
