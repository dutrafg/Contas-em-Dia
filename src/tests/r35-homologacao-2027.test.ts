import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarReceita, salvarAluno } from '@/data/repositories/receitaRepository';
import {
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import {
  criarCartao,
  estornarParcialCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  criarInvestimentoCdb,
  registrarAporte,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import {
  gerarRecorrenciasMes,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { calcularSaldoAte } from '@/domain/finance/saldo';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { avaliarLimite } from '@/domain/finance/limites';
import {
  exportarBackupJson,
  obterRevisaoBanco,
  restaurarBackupSeguro,
} from '@/services/backupService';

describe('R35 — Homologação determinística 12 meses 2027 com oráculo de centavos e roundtrip', () => {
  it('reconcilia caixa, reserva 10%/30%, mercado, cartão cruzando 2028, CDB, emergência e backups trimestrais', async () => {
    const db2027 = criarBancoIsolado(`r35-homolog-2027-${Date.now()}`);
    await inicializarBancoLocal(db2027);

    // 0) Base inicia zerada em 2027-01-01
    const saldoInicial = calcularSaldoAte(
      {
        receitas: await db2027.receitas.toArray(),
        despesas: await db2027.despesas.toArray(),
        reservas: await db2027.reservas.toArray(),
        aportes: await db2027.aportes.toArray(),
        resgates: await db2027.resgates.toArray(),
        pagamentosFatura: await db2027.pagamentosFatura.toArray(),
      },
      '2027-01-01'
    );
    expect(saldoInicial.saldoEfetivoCentavos).toBe(0);
    expect(saldoInicial.saldoLivreCentavos).toBe(0);

    // 1) Cadastros base: 3 alunos, 1 cartão Inter, 1 CDB Inter, recorrência de aluguel
    const alunos = await Promise.all([
      salvarAluno('Aluno Alpha', 50000, db2027),
      salvarAluno('Aluno Beta', 45000, db2027),
      salvarAluno('Aluno Gama', 40000, db2027),
    ]);
    const cartao = await criarCartao(
      {
        nome: 'Inter Black',
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 500000,
        limitePessoalCentavos: 120000,
        diaFechamento: 20,
        diaVencimento: 28,
        cor: '#ea580c',
      },
      db2027
    );
    const cdb = await criarInvestimentoCdb(
      {
        nome: 'CDB Liquidez Diária Inter',
        instituicao: 'Banco Inter',
        percentualCdi: 100,
        dataInicio: '2027-01-05',
        liquidez: 'diaria',
      },
      db2027
    );
    await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Aluguel Residencial',
        valorCentavos: 110000,
        diaMes: 10,
        ativa: true,
        inicioCompetencia: '2027-01',
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      undefined,
      db2027
    );

    // Oráculo independente de centavos
    let oraculoReceitasRecebidas = 0;
    let oraculoDespesasCaixa = 0;
    let oraculoPagamentosFatura = 0;
    let oraculoAportes = 0;
    let oraculoResgatesLiquidos = 0;
    let oraculoReservaObrigatoria = 0;

    for (let mes = 1; mes <= 12; mes++) {
      const comp = `2027-${String(mes).padStart(2, '0')}`;
      await definirOrcamentoMensal(comp, 'mercado', 70000, undefined, db2027);
      await definirOrcamentoMensal(comp, 'cartoes_total', 100000, undefined, db2027);

      // Recorrências do mês (aluguel previsto -> pago)
      await gerarRecorrenciasMes(comp, db2027);
      const despAluguel = (await db2027.despesas.where('competencia').equals(comp).toArray()).find(
        (d) => d.descricao === 'Aluguel Residencial'
      );
      if (despAluguel) {
        await db2027.despesas.update(despAluguel.id, { situacao: 'realizada' });
        oraculoDespesasCaixa += 110000;
      }

      // Salário R$ 3.000,00 (10% reserva = R$ 300,00)
      await criarReceita(
        {
          descricao: `Salário ${comp}`,
          origem: 'salario',
          valorCentavos: 300000,
          dataPrevista: `${comp}-05`,
          dataRecebimento: `${comp}-05`,
          situacao: 'recebida',
        },
        db2027
      );
      oraculoReceitasRecebidas += 300000;
      oraculoReservaObrigatoria += 30000;

      // 3 alunos personal (30% reserva)
      for (const [idx, aluno] of alunos.entries()) {
        const valor = aluno.valorMensalPadraoCentavos ?? 40000;
        await criarReceita(
          {
            descricao: `Personal ${aluno.nome} ${comp}`,
            origem: 'personal',
            alunoId: aluno.id,
            valorCentavos: valor,
            dataPrevista: `${comp}-${String(7 + idx).padStart(2, '0')}`,
            dataRecebimento: `${comp}-${String(7 + idx).padStart(2, '0')}`,
            situacao: 'recebida',
          },
          db2027
        );
        oraculoReceitasRecebidas += valor;
        oraculoReservaObrigatoria += Math.round((valor * 30) / 100);
      }

      // Receita irregular nos meses pares (sem reserva obrigatória)
      if (mes % 2 === 0) {
        await criarReceita(
          {
            descricao: `Consultoria Avulsa ${comp}`,
            origem: 'outra',
            valorCentavos: 25000,
            dataPrevista: `${comp}-14`,
            dataRecebimento: `${comp}-14`,
            situacao: 'recebida',
          },
          db2027
        );
        oraculoReceitasRecebidas += 25000;
      }

      // Mercado em Pix (R$ 400) + Mercado no Cartão (R$ 250; em junho estoura limite com R$ 500)
      await criarDespesa(
        {
          descricao: `Mercado Pix ${comp}`,
          valorCentavos: 40000,
          categoriaId: CATEGORIA_MERCADO_ID,
          data: `${comp}-11`,
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        db2027
      );
      oraculoDespesasCaixa += 40000;

      const valorMercadoCartao = mes === 6 ? 50000 : 25000;
      const { compra, parcelas } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: `Mercado Cartão ${comp}`,
          categoriaId: CATEGORIA_MERCADO_ID,
          valorTotalCentavos: valorMercadoCartao,
          quantidadeParcelas: 1,
          dataCompra: `${comp}-12`,
        },
        db2027
      );

      // Em março: estorno parcial de R$ 50,00 na compra de mercado
      if (mes === 3) {
        await estornarParcialCompraCartao(compra.id, 5000, db2027);
      }

      // Em outubro: compra parcelada em 6x cruzando para 2028 (out/27 a mar/28)
      if (mes === 10) {
        await registrarCompraCartao(
          {
            cartaoId: cartao.id,
            descricao: 'Notebook Trabalho 6x',
            categoriaId: 'cat-compras',
            valorTotalCentavos: 180000,
            quantidadeParcelas: 6,
            dataCompra: '2027-10-15',
          },
          db2027
        );
      }

      // Pagamento parcial + complementar da fatura do mês
      const faturaId = parcelas[0]?.faturaId;
      if (faturaId) {
        const parcelasFat = await db2027.parcelasCartao
          .where('faturaId')
          .equals(faturaId)
          .toArray();
        const totalFat = parcelasFat.reduce(
          (acc, p) => acc + Math.max(0, p.valorCentavos - (p.valorEstornadoCentavos ?? 0)),
          0
        );
        const parte1 = Math.floor(totalFat / 2);
        const parte2 = totalFat - parte1;
        if (parte1 > 0) {
          await pagarFatura(faturaId, parte1, `${comp}-25`, 'pix', db2027);
          oraculoPagamentosFatura += parte1;
        }
        if (parte2 > 0) {
          await pagarFatura(faturaId, parte2, `${comp}-28`, 'pix', db2027);
          oraculoPagamentosFatura += parte2;
        }
      }

      // Aporte mensal no CDB cobrindo reserva de salário + personal (R$ 705,00)
      await registrarAporte(
        {
          investimentoId: cdb.id,
          data: `${comp}-15`,
          valorCentavos: 70500,
          origemRecurso: 'reserva_salario',
        },
        db2027
      );
      oraculoAportes += 70500;

      // Em junho: estouro de mercado (R$ 900 > R$ 700) + uso de reserva de emergência externa sem virar receita
      if (mes === 6) {
        const despsJun = await db2027.despesas
          .where('competencia')
          .equals('2027-06')
          .toArray();
        const analiseJun = calcularAnaliseMercado(
          despsJun.filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID),
          70000,
          '2027-06',
          20
        );
        expect(analiseJun.avaliacao.estado).toBe('excedido');
        expect(avaliarLimite(analiseJun.avaliacao.gastoCentavos, 70000).restanteCentavos).toBe(
          -20000
        );

        await registrarRetiradaEmergencia(
          {
            dataRetirada: '2027-06-22',
            valorRetiradoCentavos: 20000,
            motivo: 'Imprevisto doméstico (fora das receitas)',
            origemReserva: 'externa_pre_2027',
          },
          db2027
        );
      }

      // Em novembro: resgate parcial do CDB com IR explícito (bruto R$ 500, IR R$ 25 -> líquido R$ 475)
      if (mes === 11) {
        await registrarResgate(
          {
            investimentoId: cdb.id,
            data: '2027-11-20',
            valorBrutoCentavos: 50000,
            irCentavos: 2500,
            iofCentavos: 0,
          },
          db2027
        );
        oraculoResgatesLiquidos += 47500;
      }

      // Marco trimestral: backup roundtrip em banco isolado
      if (mes % 3 === 0) {
        const json = await exportarBackupJson(db2027);
        const dbClone = criarBancoIsolado(`r35-roundtrip-m${mes}-${Date.now()}`);
        try {
          await inicializarBancoLocal(dbClone);
          await restaurarBackupSeguro(json, dbClone);
          expect(await dbClone.receitas.count()).toBe(await db2027.receitas.count());
          expect(await dbClone.despesas.count()).toBe(await db2027.despesas.count());
          expect(await dbClone.parcelasCartao.count()).toBe(await db2027.parcelasCartao.count());
        } finally {
          await dbClone.delete();
        }
      }
    }

    // Reconciliação final de 31/12/2027 com oráculo independente de centavos
    const [receitas, despesas, reservas, aportes, resgates, pagamentosFatura, parcelas] =
      await Promise.all([
        db2027.receitas.toArray(),
        db2027.despesas.toArray(),
        db2027.reservas.toArray(),
        db2027.aportes.toArray(),
        db2027.resgates.toArray(),
        db2027.pagamentosFatura.toArray(),
        db2027.parcelasCartao.toArray(),
      ]);

    const saldoFinal = calcularSaldoAte(
      { receitas, despesas, reservas, aportes, resgates, pagamentosFatura },
      '2027-12-31'
    );

    const caixaEsperado =
      oraculoReceitasRecebidas +
      oraculoResgatesLiquidos -
      oraculoDespesasCaixa -
      oraculoPagamentosFatura -
      oraculoAportes;

    expect(saldoFinal.saldoEfetivoCentavos).toBe(caixaEsperado);
    expect(oraculoReservaObrigatoria).toBe(846000); // 12 * (30000 + 15000 + 13500 + 12000)
    expect(saldoFinal.reservaPendenteCentavos).toBe(0); // 12 * 70500 = 846000 aportados

    // Parcelas de 2028 existem (jan, fev, mar/2028) sem contaminar caixa de 2027
    const parcelas2028 = parcelas.filter((p) => p.competencia.startsWith('2028-'));
    expect(parcelas2028).toHaveLength(3);

    // Patrimônio CDB positivo e coerente (846000 aportados - 50000 resgatados = 796000 capital líquido base)
    const invAtual = await db2027.investimentos.get(cdb.id);
    if (!invAtual) throw new Error('CDB não encontrado');
    const posFinal = calcularPosicaoCdb(invAtual, aportes, resgates, 13.65, '2027-12-31');
    expect(posFinal.totalAportadoCentavos).toBe(846000);
    expect(posFinal.totalResgatadoBrutoCentavos).toBe(50000);
    expect(posFinal.patrimonioConsideradoCentavos).toBeGreaterThan(796000);

    // Proteção concorrente entre dois contextos no final da homologação
    const backupFinal = await exportarBackupJson(db2027);
    const revAntes = await obterRevisaoBanco(db2027);
    await criarDespesa(
      {
        descricao: 'Concorrência Pós-Snapshot',
        valorCentavos: 1000,
        categoriaId: 'cat-outros',
        data: '2027-12-31',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      db2027
    );
    await expect(
      restaurarBackupSeguro(backupFinal, db2027, { revisaoEsperada: revAntes })
    ).rejects.toThrow(/modificada/i);

    await db2027.delete();
  }, 30000);
});
