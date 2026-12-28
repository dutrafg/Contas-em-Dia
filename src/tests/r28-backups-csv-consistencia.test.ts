import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  estornarParcialCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import {
  criarInvestimentoCdb,
  registrarAporte,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import {
  exportarBackupJson,
  exportarLancamentosCsv,
  obterRevisaoBanco,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';

describe('R28 — Backups, restauração atômica, consistência e CSV seguro (A03/A11; B01/B02/B14/B15/B20/B26)', () => {
  it('A11: neutraliza fórmulas perigosas em CSV sem corromper valores numéricos e datas', async () => {
    const db = criarBancoIsolado('r28-a11-csv');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();
      await criarReceita(
        {
          descricao: '=HYPERLINK("http://evil","Clique")',
          origem: 'salario',
          valorCentavos: 300_000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        db
      );
      await criarDespesa(
        {
          descricao: '+CMD|" /C calc"!A0',
          valorCentavos: 12_050,
          categoriaId: categorias[0]!.id,
          data: '2027-01-06',
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        db
      );
      await criarDespesa(
        {
          descricao: '@SUM(1+1)\t\r\n"teste"',
          valorCentavos: 5_000,
          categoriaId: categorias[1]!.id,
          data: '2027-01-07',
          formaPagamento: 'dinheiro',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        db
      );
      await criarDespesa(
        {
          descricao: '-2+3',
          valorCentavos: 1_000,
          categoriaId: categorias[2]!.id,
          data: '2027-01-08',
          formaPagamento: 'debito',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        db
      );

      const csv = await exportarLancamentosCsv(db);
      const linhas = csv.replace(/^\uFEFF/, '').split('\n');
      expect(linhas).toHaveLength(5);

      // Células textuais perigosas devem receber prefixo ' dentro das aspas (independente da ordem dos IDs)
      expect(linhas.some((l) => l.includes('"\'=HYPERLINK(""http://evil"",""Clique"")"'))).toBe(true);
      expect(linhas.some((l) => l.includes('"\'+CMD|"" /C calc""!A0"'))).toBe(true);
      expect(linhas.some((l) => l.includes('"\'@SUM(1+1) ""teste"""'))).toBe(true);
      expect(linhas.some((l) => l.includes('"\'-2+3"'))).toBe(true);

      // Valores numéricos e datas permanecem intactos e sem prefixo '
      expect(linhas.some((l) => l.includes(';05/01/2027;2027-01;') && l.endsWith(';3000,00'))).toBe(true);
      expect(linhas.some((l) => l.includes(';06/01/2027;2027-01;') && l.endsWith(';-120,50'))).toBe(true);
    } finally {
      await db.delete();
    }
  });

  it('B01/B02/B14/B20/B26: roundtrip completo de todos os fluxos, rollback e bloqueio de concorrência', async () => {
    const dbOrigem = criarBancoIsolado('r28-origem');
    const dbDestino = criarBancoIsolado('r28-destino');
    try {
      await inicializarBancoLocal(dbOrigem);
      await inicializarBancoLocal(dbDestino);
      const categorias = await dbOrigem.categorias.toArray();

      await criarReceita(
        {
          descricao: 'Salário Jan',
          origem: 'salario',
          valorCentavos: 300_000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        dbOrigem
      );
      await definirOrcamentoMensal('2027-01', 'mercado', 120_000, undefined, dbOrigem);

      const cartao = await criarCartao(
        {
          nome: 'Inter Backup',
          instituicao: 'Inter',
          limiteBancarioCentavos: 500_000,
          limitePessoalCentavos: 150_000,
          diaFechamento: 10,
          diaVencimento: 17,
          cor: '#007AFF',
        },
        dbOrigem
      );
      const { compra, parcelas } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Mercado Mensal',
          valorTotalCentavos: 60_000,
          quantidadeParcelas: 2,
          dataCompra: '2027-01-06',
          categoriaId: categorias[2]!.id,
        },
        dbOrigem
      );
      await estornarParcialCompraCartao(compra.id, 10_000, dbOrigem, '2027-01-08');
      await pagarFatura(parcelas[0]!.faturaId, 30_000, '2027-01-17', 'pix', dbOrigem);

      const cdb = await criarInvestimentoCdb(
        {
          nome: 'CDB Inter',
          percentualCdi: 100,
          dataInicio: '2027-01-05',
          liquidez: 'diaria',
        },
        dbOrigem
      );
      await registrarAporte(
        {
          investimentoId: cdb.id,
          data: '2027-01-05',
          valorCentavos: 50_000,
          origemRecurso: 'reserva_salario',
        },
        dbOrigem
      );
      await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-01-20',
          valorBrutoCentavos: 10_000,
          valorLiquidoCentavos: 9_800,
          tributosDesconhecidos: true,
        },
        dbOrigem
      );
      await registrarRetiradaEmergencia(
        {
          dataRetirada: '2027-01-22',
          valorRetiradoCentavos: 20_000,
          motivo: 'Farmácia urgente',
          origemReserva: 'externa_pre_2027',
        },
        dbOrigem
      );

      const json = await exportarBackupJson(dbOrigem);
      expect(validarBackupJson(json).valido).toBe(true);

      // Concorrência (B14/B20): revisão esperada incorreta bloqueia restauração sem apagar destino
      const revDestino = await obterRevisaoBanco(dbDestino);
      await expect(
        restaurarBackupSeguro(json, dbDestino, { revisaoEsperada: revDestino + 99 })
      ).rejects.toThrow(/modificada/i);

      // Falha injetada durante transação reverte atomicamente sem perder categorias do destino
      await expect(
        restaurarBackupSeguro(json, dbDestino, { injetarFalhaTeste: true })
      ).rejects.toThrow(/Falha simulada/i);
      expect(await dbDestino.categorias.count()).toBeGreaterThan(0);
      expect(await dbDestino.receitas.count()).toBe(0);

      // Restauração normal com revisão correta
      await restaurarBackupSeguro(json, dbDestino, { revisaoEsperada: revDestino });
      expect(await dbDestino.receitas.count()).toBe(1);
      expect(await dbDestino.comprasCartao.count()).toBe(1);
      expect(await dbDestino.resgates.count()).toBe(1);
      expect(await dbDestino.emergencias.count()).toBe(1);

      // Reexportação pós-restauração continua válida
      const reexportado = await exportarBackupJson(dbDestino);
      expect(validarBackupJson(reexportado).valido).toBe(true);
    } finally {
      await dbOrigem.delete();
      await dbDestino.delete();
    }
  });
});
