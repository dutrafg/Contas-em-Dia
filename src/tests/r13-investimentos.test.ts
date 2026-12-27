import { describe, expect, it } from 'vitest';
import { ContasDatabase } from '@/data/database/schema';
import {
  conciliarSaldoBanco,
  criarInvestimentoCdb,
  registrarAporte,
  registrarResgate,
} from '@/data/repositories/investimentoRepository';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import type { Aporte, Investimento, PontoTaxaCdi, Resgate } from '@/domain/types/finance';

function criarCdbBase(overrides: Partial<Investimento> = {}): Investimento {
  return {
    id: 'cdb-1',
    nome: 'CDB Inter 100%',
    instituicao: 'Banco Inter',
    tipo: 'cdb_cdi',
    percentualCdi: 100,
    dataInicio: '2027-01-01',
    liquidez: 'diaria',
    ativo: true,
    criadoEm: '2027-01-01T00:00:00.000Z',
    atualizadoEm: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function criarAporte(
  id: string,
  data: string,
  valorCentavos: number,
  investimentoId = 'cdb-1'
): Aporte {
  return {
    id,
    investimentoId,
    data,
    competencia: data.slice(0, 7),
    valorCentavos,
    origemRecurso: 'extra',
    criadoEm: `${data}T10:00:00.000Z`,
  };
}

function criarResgate(
  id: string,
  data: string,
  valorBrutoCentavos: number,
  irCentavos = 0,
  iofCentavos = 0,
  investimentoId = 'cdb-1'
): Resgate {
  return {
    id,
    investimentoId,
    data,
    competencia: data.slice(0, 7),
    valorBrutoCentavos,
    irCentavos: irCentavos || undefined,
    iofCentavos: iofCentavos || undefined,
    valorLiquidoCentavos: valorBrutoCentavos - irCentavos - iofCentavos,
    criadoEm: `${data}T15:00:00.000Z`,
  };
}

describe('R13 — Motor de investimentos e patrimônio (B03, B04, B12, B13)', () => {
  it('B03: resgate parcial sobre saldo com rendimento preserva patrimônio remanescente exato', () => {
    const cdb = criarCdbBase();
    // Aporte de R$ 1.000,00 em 2027-01-01. Com 10% a.a. em exatos 252 dias úteis (~1 ano útil),
    // o rendimento bruto é exatamente R$ 100,00 (saldo bruto = R$ 1.100,00).
    // Vamos usar uma série diária fixa de 10% em 1 dia útil para testar com precisão aritmética exata:
    // Em 2027-01-04 (segunda), taxa diária = 10% => R$ 1.000,00 vira R$ 1.100,00.
    const serieExata: PontoTaxaCdi[] = [
      { data: '2027-01-04', taxaDiariaPercentual: 10 },
      { data: '2027-01-05', taxaDiariaPercentual: 0 },
    ];
    const aportes = [criarAporte('ap-1', '2027-01-01', 100_000)];
    // Resgate bruto de R$ 200,00 em 2027-01-04 (quando saldo bruto é R$ 1.100,00)
    const resgates = [criarResgate('rg-1', '2027-01-04', 20_000, 409, 0)];

    const pos = calcularPosicaoCdb(
      cdb,
      aportes,
      resgates,
      { serieHistoricaCdi: serieExata },
      '2027-01-10'
    );

    // Patrimônio bruto remanescente DEVE ser exatamente R$ 900,00 (1.100 - 200)
    expect(pos.saldoBrutoEstimadoCentavos).toBe(90_000);
    // Principal remanescente: 1000 * (9/11) = 818,18; rendimento não realizado: 100 * (9/11) = 81,82
    expect(pos.principalRemanescenteCentavos).toBe(81_818);
    expect(pos.rendimentoNaoRealizadoBrutoCentavos).toBe(8_182);
    expect(pos.rendimentoRealizadoBrutoCentavos).toBe(1_818);
    expect(pos.rendimentoBrutoAcumuladoTotalCentavos).toBe(10_000);
    expect(pos.tributosResgatesCentavos).toBe(409);
    expect(pos.totalResgatadoLiquidoCentavos).toBe(19_591);
  });

  it('B03: resgate total zera patrimônio e preserva rendimento realizado', () => {
    const cdb = criarCdbBase();
    const serieExata: PontoTaxaCdi[] = [
      { data: '2027-01-04', taxaDiariaPercentual: 10 },
      { data: '2027-01-05', taxaDiariaPercentual: 0 },
    ];
    const aportes = [criarAporte('ap-1', '2027-01-01', 100_000)];
    const resgates = [criarResgate('rg-1', '2027-01-04', 110_000, 2_250, 0)];

    const pos = calcularPosicaoCdb(
      cdb,
      aportes,
      resgates,
      { serieHistoricaCdi: serieExata },
      '2027-01-10'
    );

    expect(pos.saldoBrutoEstimadoCentavos).toBe(0);
    expect(pos.saldoLiquidoEstimadoCentavos).toBe(0);
    expect(pos.principalRemanescenteCentavos).toBe(0);
    expect(pos.rendimentoRealizadoBrutoCentavos).toBe(10_000);
    expect(pos.patrimonioConsideradoCentavos).toBe(0);
  });

  it('B03: múltiplos aportes e resgates sucessivos em datas diferentes mantêm consistência', () => {
    const cdb = criarCdbBase();
    const aportes = [
      criarAporte('ap-1', '2027-01-05', 100_000),
      criarAporte('ap-2', '2027-03-05', 50_000),
      criarAporte('ap-3', '2027-05-05', 50_000),
    ];
    const resgates = [
      criarResgate('rg-1', '2027-04-10', 30_000, 500, 0),
      criarResgate('rg-2', '2027-06-10', 40_000, 700, 0),
    ];

    const pos = calcularPosicaoCdb(cdb, aportes, resgates, 12, '2027-07-01');
    expect(pos.totalAportadoCentavos).toBe(200_000);
    expect(pos.totalResgatadoBrutoCentavos).toBe(70_000);
    expect(pos.principalRemanescenteCentavos).toBeGreaterThan(130_000); // parte do resgate saiu do rendimento
    expect(pos.saldoBrutoEstimadoCentavos).toBeGreaterThan(pos.principalRemanescenteCentavos);
    expect(pos.saldoLiquidoEstimadoCentavos).toBeLessThanOrEqual(pos.saldoBrutoEstimadoCentavos);
  });

  it('B04: conciliação bancária incorpora aportes e resgates posteriores sem duplicar anteriores', async () => {
    const testDb = new ContasDatabase(`r13_b04_${Date.now()}`);
    await testDb.open();
    try {
      const cdb = await criarInvestimentoCdb(
        { nome: 'CDB Reserva', percentualCdi: 100, dataInicio: '2027-01-01', liquidez: 'diaria' },
        testDb
      );

      // Aporte anterior à conciliação (NÃO pode ser somado novamente ao saldo conciliado)
      await registrarAporte(
        { investimentoId: cdb.id, data: '2027-01-05', valorCentavos: 100_000, origemRecurso: 'extra' },
        testDb
      );

      // Conciliação em 2027-02-01: banco informa R$ 101.200,00 líquidos
      await conciliarSaldoBanco(cdb.id, 101_200, '2027-02-01', 'liquido', testDb);

      // Novo aporte posterior à conciliação: + R$ 50.000,00 em 2027-02-10
      await registrarAporte(
        { investimentoId: cdb.id, data: '2027-02-10', valorCentavos: 50_000, origemRecurso: 'extra' },
        testDb
      );

      // Resgate posterior à conciliação: R$ 20.000 bruto / R$ 19.500 líquido em 2027-02-20
      await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-02-20',
          valorBrutoCentavos: 20_000,
          irCentavos: 500,
        },
        testDb
      );

      const invAtualizado = (await testDb.investimentos.get(cdb.id))!;
      const aportes = await testDb.aportes.toArray();
      const resgates = await testDb.resgates.toArray();

      // Na data da conciliação (2027-02-01): saldo exato informado pelo banco, sem duplicar aporte de 05/01
      const posNaConc = calcularPosicaoCdb(invAtualizado, aportes, resgates, 12, '2027-02-01');
      expect(posNaConc.patrimonioConsideradoCentavos).toBe(101_200);
      expect(posNaConc.origemPatrimonio).toBe('banco_real');
      expect(posNaConc.conciliacaoDesatualizada).toBe(false);

      // Em 2027-02-28: 101.200 + 50.000 - 19.500 = 131.700
      const posDepois = calcularPosicaoCdb(invAtualizado, aportes, resgates, 12, '2027-02-28');
      expect(posDepois.aportesPosConciliacaoCentavos).toBe(50_000);
      expect(posDepois.resgatesPosConciliacaoCentavos).toBe(19_500);
      expect(posDepois.saldoConciliadoAjustadoCentavos).toBe(131_700);
      expect(posDepois.patrimonioConsideradoCentavos).toBe(131_700);
      expect(posDepois.origemPatrimonio).toBe('banco_conciliado_ajustado');
      expect(posDepois.conciliacaoDesatualizada).toBe(true);

      // Nova conciliação preserva histórico
      await conciliarSaldoBanco(cdb.id, 132_500, '2027-03-01', 'liquido', testDb);
      const invComHist = (await testDb.investimentos.get(cdb.id))!;
      expect(invComHist.historicoConciliacoes?.length).toBe(2);
      const posMarco = calcularPosicaoCdb(invComHist, aportes, resgates, 12, '2027-03-01');
      expect(posMarco.patrimonioConsideradoCentavos).toBe(132_500);
      expect(posMarco.conciliacaoDesatualizada).toBe(false);
    } finally {
      await testDb.delete();
    }
  });

  it('B12: filtragem temporal rigorosa impede que aportes/resgates futuros contaminem datas passadas', () => {
    const cdb = criarCdbBase({
      saldoInformadoBancoCentavos: 250_000,
      dataSaldoInformado: '2027-06-01',
      naturezaSaldoInformado: 'liquido',
    });
    const aportes = [
      criarAporte('ap-jan', '2027-01-10', 100_000),
      criarAporte('ap-mar', '2027-03-10', 100_000),
    ];
    const resgates = [criarResgate('rg-abr', '2027-04-10', 50_000)];

    // Consulta em 2027-01-31: só deve ver aporte de janeiro, sem resgate de abril nem conciliação de junho
    const posJan = calcularPosicaoCdb(cdb, aportes, resgates, undefined, '2027-01-31');
    expect(posJan.totalAportadoCentavos).toBe(100_000);
    expect(posJan.totalResgatadoBrutoCentavos).toBe(0);
    expect(posJan.saldoInformadoBancoCentavos).toBeNull();
    expect(posJan.patrimonioConsideradoCentavos).toBe(100_000);

    // Consulta antes do início do investimento: tudo zerado
    const posAntes = calcularPosicaoCdb(cdb, aportes, resgates, 12, '2026-12-31');
    expect(posAntes.patrimonioConsideradoCentavos).toBe(0);
  });

  it('B13: série histórica variável de CDI produz cálculo distinto da taxa constante e sinaliza estimativa simplificada', () => {
    const cdb = criarCdbBase();
    const aportes = [criarAporte('ap-1', '2027-01-04', 100_000)];

    // Sem taxa: não inventa rendimento
    const posSemTaxa = calcularPosicaoCdb(cdb, aportes, [], undefined, '2027-06-30');
    expect(posSemTaxa.metodoEstimativaCdi).toBe('sem_taxa');
    expect(posSemTaxa.rendimentoBrutoEstimadoCentavos).toBe(0);

    // Taxa anual constante: sinaliza estimativaSimplificada = true
    const posConstante = calcularPosicaoCdb(cdb, aportes, [], 10, '2027-06-30');
    expect(posConstante.metodoEstimativaCdi).toBe('taxa_constante_simplificada');
    expect(posConstante.estimativaSimplificada).toBe(true);

    // Série histórica com mudança de taxa no meio do período (10% -> 14% a partir de 2027-04-01)
    const serieVariavel: PontoTaxaCdi[] = [
      { data: '2027-01-01', taxaAnualPercentual: 10 },
      { data: '2027-04-01', taxaAnualPercentual: 14 },
    ];
    const posVariavel = calcularPosicaoCdb(
      cdb,
      aportes,
      [],
      { serieHistoricaCdi: serieVariavel },
      '2027-06-30'
    );
    expect(posVariavel.metodoEstimativaCdi).toBe('serie_historica');
    expect(posVariavel.estimativaSimplificada).toBe(false);
    expect(posVariavel.rendimentoBrutoEstimadoCentavos).toBeGreaterThan(
      posConstante.rendimentoBrutoEstimadoCentavos
    );
  });
});
