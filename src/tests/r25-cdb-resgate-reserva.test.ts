import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  conciliarSaldoBanco,
  criarInvestimentoCdb,
  registrarAporte,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { calcularSaldoAte } from '@/domain/finance/saldo';

describe('R25 — CDB, resgate verificável, tributos e reservas 10%/30% (A01/A02; B03/B04/B16/B17/B21)', () => {
  it('A01: bloqueia resgate maior que saldo verificável impedindo caixa sem lastro', async () => {
    const db = criarBancoIsolado('r25-a01-resgate-sem-lastro');
    try {
      await inicializarBancoLocal(db);
      const cdb = await criarInvestimentoCdb(
        {
          nome: 'CDB Inter Liquidez Diária',
          percentualCdi: 100,
          dataInicio: '2027-01-05',
          liquidez: 'diaria',
        },
        db
      );

      // Aporte anterior ao início do CDB bloqueado
      await expect(
        registrarAporte(
          {
            investimentoId: cdb.id,
            data: '2027-01-04',
            valorCentavos: 10_000,
            origemRecurso: 'extra',
          },
          db
        )
      ).rejects.toThrow(RangeError);

      await registrarAporte(
        {
          investimentoId: cdb.id,
          data: '2027-01-05',
          valorCentavos: 10_000, // R$ 100,00
          origemRecurso: 'extra',
        },
        db
      );

      // Tentativa de resgatar R$ 500,00 com apenas R$ 100,00 aplicados -> BLOQUEADA
      await expect(
        registrarResgate(
          {
            investimentoId: cdb.id,
            data: '2027-01-05',
            valorBrutoCentavos: 50_000,
          },
          db
        )
      ).rejects.toThrow(RangeError);

      expect(await db.resgates.count()).toBe(0);

      // Resgate no mesmo dia até o limite aportado (R$ 100,00) é permitido
      await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-01-05',
          valorBrutoCentavos: 10_000,
          valorLiquidoCentavos: 10_000,
        },
        db
      );

      // Segundo resgate com saldo zerado deve ser bloqueado
      await expect(
        registrarResgate(
          {
            investimentoId: cdb.id,
            data: '2027-01-06',
            valorBrutoCentavos: 100,
          },
          db
        )
      ).rejects.toThrow(RangeError);
    } finally {
      await db.delete();
    }
  });

  it('A01/A02: valida bruto, IR, IOF e líquido; não infere tributos zero quando desconhecidos', async () => {
    const db = criarBancoIsolado('r25-a02-tributos');
    try {
      await inicializarBancoLocal(db);
      const cdb = await criarInvestimentoCdb(
        {
          nome: 'CDB Inter 100%',
          percentualCdi: 100,
          dataInicio: '2027-01-05',
          liquidez: 'diaria',
        },
        db
      );
      await registrarAporte(
        {
          investimentoId: cdb.id,
          data: '2027-01-05',
          valorCentavos: 100_000, // R$ 1.000,00
          origemRecurso: 'extra',
        },
        db
      );

      // Divergência bruto - IR - IOF != líquido deve falhar
      await expect(
        registrarResgate(
          {
            investimentoId: cdb.id,
            data: '2027-01-20',
            valorBrutoCentavos: 20_000,
            irCentavos: 300,
            iofCentavos: 200,
            valorLiquidoCentavos: 19_900, // errado: deveria ser 19.500
          },
          db
        )
      ).rejects.toThrow(RangeError);

      // Resgate com IR e IOF informados
      const r1 = await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-01-20',
          valorBrutoCentavos: 20_000,
          irCentavos: 300,
          iofCentavos: 200,
          valorLiquidoCentavos: 19_500,
        },
        db
      );
      expect(r1.valorLiquidoCentavos).toBe(19_500);
      expect(r1.irCentavos).toBe(300);
      expect(r1.iofCentavos).toBe(200);

      // Resgate com tributos desconhecidos: líquido < bruto, mas IR e IOF ficam undefined (não zero)
      const r2 = await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-01-25',
          valorBrutoCentavos: 10_000,
          valorLiquidoCentavos: 9_850,
          tributosDesconhecidos: true,
        },
        db
      );
      expect(r2.valorLiquidoCentavos).toBe(9_850);
      expect(r2.irCentavos).toBeUndefined();
      expect(r2.iofCentavos).toBeUndefined();

      // Se banco rendeu acima da estimativa sem CDI, exige conciliação explícita antes do resgate
      await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-02-10',
          valorBrutoCentavos: 75_000, // maior que os 70.000 remanescentes
          irCentavos: 1_000,
          valorLiquidoCentavos: 74_000,
          conciliarSaldoBrutoAntesCentavos: 75_000,
        },
        db
      );

      const invAtual = (await db.investimentos.get(cdb.id))!;
      expect(invAtual.historicoConciliacoes?.length).toBe(1);
      expect(invAtual.naturezaSaldoInformado).toBe('bruto');

      // Caixa recebe apenas os valores líquidos efetivamente creditados
      const saldo = calcularSaldoAte(
        {
          receitas: await db.receitas.toArray(),
          despesas: await db.despesas.toArray(),
          aportes: await db.aportes.toArray(),
          resgates: await db.resgates.toArray(),
          pagamentosFatura: await db.pagamentosFatura.toArray(),
          reservas: await db.reservas.toArray(),
        },
        '2027-02-28'
      );
      // -100.000 aportado + (19.500 + 9.850 + 74.000) líquido = +3.350 (rendimento líquido real)
      expect(saldo.saldoEfetivoCentavos).toBe(3_350);
    } finally {
      await db.delete();
    }
  });

  it('B16/B17/B21: reservas 10% salário + 30% personal, conciliação e isolamento da emergência', async () => {
    const db = criarBancoIsolado('r25-reservas-emergencia');
    try {
      await inicializarBancoLocal(db);
      await criarReceita(
        {
          descricao: 'Salário Jan/2027',
          origem: 'salario',
          valorCentavos: 300_000, // R$ 3.000 -> R$ 300 reserva
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        db
      );
      await criarReceita(
        {
          descricao: 'Personal Aluno A',
          origem: 'personal',
          valorCentavos: 50_000, // R$ 500 -> R$ 150 reserva
          dataPrevista: '2027-01-10',
          dataRecebimento: '2027-01-10',
          situacao: 'recebida',
        },
        db
      );
      // Retirada de emergência NÃO entra como receita nem amplia caixa operacional
      await registrarRetiradaEmergencia(
        {
          dataRetirada: '2027-01-12',
          valorRetiradoCentavos: 40_000,
          motivo: 'Consulta médica emergencial',
          origemReserva: 'externa_pre_2027',
        },
        db
      );

      const saldo = calcularSaldoAte(
        {
          receitas: await db.receitas.toArray(),
          despesas: await db.despesas.toArray(),
          aportes: await db.aportes.toArray(),
          resgates: await db.resgates.toArray(),
          pagamentosFatura: await db.pagamentosFatura.toArray(),
          reservas: await db.reservas.toArray(),
        },
        '2027-01-31'
      );
      expect(saldo.saldoEfetivoCentavos).toBe(350_000);
      expect(saldo.reservaPendenteCentavos).toBe(45_000); // R$ 300 + R$ 150
      expect(saldo.saldoLivreCentavos).toBe(305_000);

      // Conciliação com ausência de taxa CDI mantém rótulo explícito e não inventa rendimento
      const cdb = await criarInvestimentoCdb(
        {
          nome: 'CDB Reserva',
          percentualCdi: 100,
          dataInicio: '2027-01-10',
          liquidez: 'diaria',
        },
        db
      );
      await registrarAporte(
        {
          investimentoId: cdb.id,
          data: '2027-01-10',
          valorCentavos: 45_000,
          origemRecurso: 'reserva_salario',
        },
        db
      );
      await conciliarSaldoBanco(cdb.id, 45_300, '2027-01-20', 'liquido', db);
      const inv = (await db.investimentos.get(cdb.id))!;
      const pos = calcularPosicaoCdb(
        inv,
        await db.aportes.toArray(),
        await db.resgates.toArray(),
        undefined,
        '2027-01-31'
      );
      expect(pos.origemPatrimonio).toBe('banco_conciliado_ajustado');
      expect(pos.conciliacaoDesatualizada).toBe(true);
      expect(pos.patrimonioConsideradoCentavos).toBe(45_300);
    } finally {
      await db.delete();
    }
  });
});
