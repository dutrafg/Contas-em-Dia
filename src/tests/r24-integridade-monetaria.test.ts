import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarCartao, registrarCompraCartao } from '@/data/repositories/cartaoRepository';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import {
  DATA_INICIO_EDICAO_2027,
  dataPadraoCompetencia,
  estaNaEdicaoAtual,
  validarDataCivil,
  validarDataDentroDaEdicao,
} from '@/domain/finance/date';
import {
  dividirParcelasExatas,
  MAX_CENTAVOS_SEGUROS,
  MAX_PARCELAS_CARTAO,
  reaisParaCentavos,
  tentarConverterReaisParaCentavos,
} from '@/domain/finance/money';
import {
  calcularSaldoAte,
  detectarRegistrosAnterioresAEdicao,
} from '@/domain/finance/saldo';
import { exportarBackupJson, restaurarBackupSeguro } from '@/services/backupService';

describe('R24 — Integridade monetária, datas civis e limites unificados (A03/A06/A07)', () => {
  it('A07: parser pt-BR aceita formatos inequívocos e rejeita ambiguidades como 1.23', () => {
    expect(reaisParaCentavos('0,01')).toBe(1);
    expect(reaisParaCentavos('1,23')).toBe(123);
    expect(reaisParaCentavos('1,2')).toBe(120);
    expect(reaisParaCentavos('1.234,56')).toBe(123456);
    expect(reaisParaCentavos('1.234')).toBe(123400);
    expect(reaisParaCentavos('R$ 3.000,00')).toBe(300000);
    expect(reaisParaCentavos('0')).toBe(0);

    // Ambiguidades e entradas inválidas devem falhar explicitamente
    const invalidos = [
      '1.23',
      '1.2',
      '1.2345',
      '1,234',
      '1,2,3',
      '1..000',
      '',
      '   ',
      '-10,00',
      'abc',
      '999999999999,99',
    ];
    for (const entrada of invalidos) {
      expect(() => reaisParaCentavos(entrada)).toThrow(RangeError);
      expect(tentarConverterReaisParaCentavos(entrada).ok).toBe(false);
    }

    expect(() => reaisParaCentavos(-1)).toThrow(RangeError);
    expect(() => reaisParaCentavos(Number.NaN)).toThrow(RangeError);
    expect(() => reaisParaCentavos(MAX_CENTAVOS_SEGUROS / 100 + 1)).toThrow(RangeError);
  });

  it('A03: unifica limite de parcelas em 1..120 no motor, repositório e backup sem deixar órfãos', async () => {
    expect(MAX_PARCELAS_CARTAO).toBe(120);
    expect(dividirParcelasExatas(1, 1)).toEqual([1]);
    expect(dividirParcelasExatas(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(dividirParcelasExatas(120000, 18)).toHaveLength(18);
    expect(dividirParcelasExatas(120000, 120)).toHaveLength(120);

    expect(() => dividirParcelasExatas(10000, 0)).toThrow(RangeError);
    expect(() => dividirParcelasExatas(10000, 121)).toThrow(RangeError);

    const db = criarBancoIsolado('r24-a03-parcelas');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();
      const cartao = await criarCartao(
        {
          nome: 'Inter R24',
          instituicao: 'Banco Inter',
          limiteBancarioCentavos: 500000,
          limitePessoalCentavos: 200000,
          diaFechamento: 10,
          diaVencimento: 17,
          cor: '#007AFF',
        },
        db
      );

      // Rejeição atômica de 121 parcelas: zero registros órfãos
      await expect(
        registrarCompraCartao(
          {
            cartaoId: cartao.id,
            descricao: 'Compra acima do limite',
            valorTotalCentavos: 121000,
            quantidadeParcelas: 121,
            dataCompra: '2027-01-05',
            categoriaId: categorias[0]!.id,
          },
          db
        )
      ).rejects.toThrow(RangeError);

      expect(await db.comprasCartao.count()).toBe(0);
      expect(await db.parcelasCartao.count()).toBe(0);
      expect(await db.despesas.count()).toBe(0);

      // 120 parcelas é aceita e passa no roundtrip do backup (B01/B26)
      await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Compra limite 120x',
          valorTotalCentavos: 120000,
          quantidadeParcelas: 120,
          dataCompra: '2027-01-05',
          categoriaId: categorias[0]!.id,
        },
        db
      );
      const json = await exportarBackupJson(db);
      const dbRestaurado = criarBancoIsolado('r24-a03-restore');
      try {
        await inicializarBancoLocal(dbRestaurado);
        await restaurarBackupSeguro(json, dbRestaurado);
        expect(await dbRestaurado.comprasCartao.count()).toBe(1);
        expect(await dbRestaurado.parcelasCartao.count()).toBe(120);
      } finally {
        await dbRestaurado.delete();
      }
    } finally {
      await db.delete();
    }
  });

  it('A06: impede mistura de registros anteriores a 01/01/2027 sem apagar dados legados existentes', async () => {
    expect(() => validarDataCivil('2027-02-29')).toThrow(RangeError);
    expect(validarDataCivil('2028-02-29')).toBe('2028-02-29');
    expect(estaNaEdicaoAtual('2026-12-31')).toBe(false);
    expect(estaNaEdicaoAtual(DATA_INICIO_EDICAO_2027)).toBe(true);
    expect(() => validarDataDentroDaEdicao('2026-12-31')).toThrow(RangeError);
    expect(dataPadraoCompetencia('2027-03', '2027-03-19')).toBe('2027-03-19');
    expect(dataPadraoCompetencia('2027-04', '2027-03-19')).toBe('2027-04-01');

    const db = criarBancoIsolado('r24-a06-legado');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();

      // Criação nova com data < 2027-01-01 deve ser rejeitada
      await expect(
        criarReceita(
          {
            descricao: 'Salário Dez/2026',
            origem: 'salario',
            valorCentavos: 300000,
            dataPrevista: '2026-12-30',
            dataRecebimento: '2026-12-30',
            situacao: 'recebida',
          },
          db
        )
      ).rejects.toThrow(RangeError);

      await expect(
        criarDespesa(
          {
            descricao: 'Mercado Dez/2026',
            valorCentavos: 5000,
            categoriaId: categorias[0]!.id,
            data: '2026-12-29',
            formaPagamento: 'pix',
            tipo: 'variavel',
            situacao: 'realizada',
          },
          db
        )
      ).rejects.toThrow(RangeError);

      // Se um registro pré-2027 já existir na base (migração), não é apagado, mas fica fora do saldo 2027 e gera alerta
      await db.receitas.add({
        id: 'rec-legado-2026',
        descricao: 'Receita legada 2026',
        origem: 'salario',
        valorCentavos: 500000,
        dataPrevista: '2026-12-15',
        dataRecebimento: '2026-12-15',
        competencia: '2026-12',
        situacao: 'recebida',
        percentualReservaAplicado: 10,
        valorReservadoCentavos: 50000,
        criadoEm: '2026-12-15T10:00:00.000Z',
        atualizadoEm: '2026-12-15T10:00:00.000Z',
      });

      await criarReceita(
        {
          descricao: 'Salário Jan/2027',
          origem: 'salario',
          valorCentavos: 300000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        db
      );

      const base = {
        receitas: await db.receitas.toArray(),
        despesas: await db.despesas.toArray(),
        aportes: await db.aportes.toArray(),
        resgates: await db.resgates.toArray(),
        pagamentosFatura: await db.pagamentosFatura.toArray(),
        reservas: await db.reservas.toArray(),
      };

      const saldo = calcularSaldoAte(base, '2027-01-31');
      expect(saldo.saldoEfetivoCentavos).toBe(300000);
      expect(saldo.reservaPendenteCentavos).toBe(30000);
      expect(saldo.saldoLivreCentavos).toBe(270000);

      const alerta = detectarRegistrosAnterioresAEdicao(base);
      expect(alerta.total).toBe(1);
      expect(alerta.receitas).toBe(1);
      // Registro legado permanece preservado na tabela sem exclusão silenciosa
      expect(await db.receitas.get('rec-legado-2026')).toBeDefined();
    } finally {
      await db.delete();
    }
  });
});
