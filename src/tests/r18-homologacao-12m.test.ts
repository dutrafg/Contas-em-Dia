import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  estornarCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import {
  conciliarSaldoBanco,
  criarInvestimentoCdb,
  registrarAporte,
  registrarReposicaoEmergencia,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import { calcularEstatisticasMes } from '@/domain/finance/estatisticas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import type { PontoTaxaCdi } from '@/domain/types/finance';
import {
  exportarBackupJson,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';

describe('R18 — Homologação financeira integrada de 12 meses sintéticos (2027)', () => {
  it('simula 12 meses completos em banco isolado e reconcilia 100% dos totais com cálculo independente', async () => {
    const banco = criarBancoIsolado(`r18_homolog_12m_${Date.now()}`);
    const bancoRestaurado = criarBancoIsolado(`r18_homolog_restore_${Date.now()}`);

    try {
      await inicializarBancoLocal(banco);
      await inicializarBancoLocal(bancoRestaurado);

      // Cartão com fechamento dia 31 e vencimento dia 10 (B05/B06)
      const cartao = await criarCartao(
        {
          nome: 'Inter Black 2027',
          instituicao: 'Banco Inter',
          limiteBancarioCentavos: 1_000_000,
          limitePessoalCentavos: 300_000,
          diaFechamento: 31,
          diaVencimento: 10,
          cor: '#2563eb',
        },
        banco
      );

      // Compra parcelada em 12x de R$ 1.200,00 (R$ 100,00/mês) em 2027-01-10
      await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Notebook Trabalho',
          valorTotalCentavos: 120_000,
          quantidadeParcelas: 12,
          dataCompra: '2027-01-10',
          categoriaId: 'cat-compras',
          estabelecimento: 'Loja Tech',
        },
        banco
      );

      // Compra estornada em março (B08)
      const { compra: compraEstornada } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Pedido Cancelado',
          valorTotalCentavos: 45_000,
          quantidadeParcelas: 3,
          dataCompra: '2027-03-10',
          categoriaId: 'cat-compras',
        },
        banco
      );
      await estornarCompraCartao(compraEstornada.id, banco);

      // CDB Banco Inter 100% CDI
      const cdb = await criarInvestimentoCdb(
        {
          nome: 'CDB Inter 100%',
          instituicao: 'Banco Inter',
          percentualCdi: 100,
          dataInicio: '2027-01-01',
          liquidez: 'diaria',
        },
        banco
      );

      // 12 meses de operações (2027-01 a 2027-12)
      for (let m = 1; m <= 12; m++) {
        const mm = String(m).padStart(2, '0');
        const comp = `2027-${mm}`;

        // Salário R$ 5.000 (10% = R$ 500) + Personal R$ 2.000 (30% = R$ 600)
        await criarReceita(
          {
            descricao: `Salário ${comp}`,
            origem: 'salario',
            valorCentavos: 500_000,
            dataPrevista: `${comp}-05`,
            dataRecebimento: `${comp}-05`,
            situacao: 'recebida',
          },
          banco
        );
        await criarReceita(
          {
            descricao: `Personal ${comp}`,
            origem: 'personal',
            valorCentavos: 200_000,
            dataPrevista: `${comp}-10`,
            dataRecebimento: `${comp}-10`,
            situacao: 'recebida',
          },
          banco
        );

        // Despesa fixa realizada R$ 1.800 + 2 despesas de mercado R$ 400 cada
        await criarDespesa(
          {
            descricao: `Moradia ${comp}`,
            valorCentavos: 180_000,
            categoriaId: 'cat-moradia',
            data: `${comp}-06`,
            formaPagamento: 'pix',
            tipo: 'fixa',
            situacao: 'realizada',
          },
          banco
        );
        await criarDespesa(
          {
            descricao: `Mercado 1 ${comp}`,
            valorCentavos: 40_000,
            categoriaId: CATEGORIA_MERCADO_ID,
            data: `${comp}-08`,
            formaPagamento: 'debito',
            estabelecimento: 'Supermercado Local',
            tipo: 'variavel',
            situacao: 'realizada',
          },
          banco
        );
        await criarDespesa(
          {
            descricao: `Mercado 2 ${comp}`,
            valorCentavos: 40_000,
            categoriaId: CATEGORIA_MERCADO_ID,
            data: `${comp}-20`,
            formaPagamento: 'pix',
            estabelecimento: 'Supermercado Local',
            tipo: 'variavel',
            situacao: 'realizada',
          },
          banco
        );

        await definirOrcamentoMensal(comp, 'mercado', 100_000, undefined, banco);

        // Aporte mensal de R$ 1.100 (cumprindo 100% da reserva obrigatória)
        await registrarAporte(
          {
            investimentoId: cdb.id,
            data: `${comp}-12`,
            valorCentavos: 110_000,
            origemRecurso: 'reserva_salario',
          },
          banco
        );

        // Pagar a fatura da competência (R$ 100,00)
        const fatura = await banco.faturas
          .where('competencia')
          .equals(comp)
          .first();
        if (fatura) {
          await pagarFatura(fatura.id, 10_000, `${comp}-15`, 'pix', banco);
        }
      }

      // 2 despesas previstas em dezembro (NÃO entram nas realizadas — B10)
      await criarDespesa(
        {
          descricao: 'IPVA Previsto',
          valorCentavos: 150_000,
          categoriaId: 'cat-moradia',
          data: '2027-12-28',
          formaPagamento: 'boleto',
          tipo: 'fixa',
          situacao: 'prevista',
        },
        banco
      );

      // Resgate parcial em julho (B03) + conciliação em agosto (B04)
      await registrarResgate(
        {
          investimentoId: cdb.id,
          data: '2027-07-20',
          valorBrutoCentavos: 200_000,
          irCentavos: 3_000,
        },
        banco
      );
      await conciliarSaldoBanco(cdb.id, 720_000, '2027-08-31', 'liquido', banco);

      // Retirada de emergência pré-2027 com reposição parcial
      const emg = await registrarRetiradaEmergencia(
        {
          dataRetirada: '2027-05-14',
          valorRetiradoCentavos: 50_000,
          motivo: 'Reparo doméstico',
          origemReserva: 'externa_pre_2027',
        },
        banco
      );
      await registrarReposicaoEmergencia(emg.id, 20_000, banco);

      // === Conferência independente de totais anuais ===
      const [recs, desps, cats, parcs, aps, rgs, comps, pgs, invs, fats] =
        await Promise.all([
          banco.receitas.toArray(),
          banco.despesas.toArray(),
          banco.categorias.toArray(),
          banco.parcelasCartao.toArray(),
          banco.aportes.toArray(),
          banco.resgates.toArray(),
          banco.comprasCartao.toArray(),
          banco.pagamentosFatura.toArray(),
          banco.investimentos.toArray(),
          banco.faturas.toArray(),
        ]);

      const totalReceitasAno = recs.reduce((acc, r) => acc + r.valorCentavos, 0);
      const totalReservasAno = recs.reduce((acc, r) => acc + r.valorReservadoCentavos, 0);
      expect(totalReceitasAno).toBe(8_400_000); // R$ 84.000,00
      expect(totalReservasAno).toBe(1_320_000); // R$ 13.200,00

      // Estatísticas de dezembro (B10 + B11)
      const statsDez = calcularEstatisticasMes('2027-12', recs, desps, cats, parcs, aps, {
        visao: 'competencia_mensal',
        comprasCartao: comps,
        pagamentosFatura: pgs,
      });
      // Realizadas de dez: 180.000 (moradia) + 80.000 (mercado) + 10.000 (parcela 12/12) = 270.000
      expect(statsDez.totalDespesasRealizadasCentavos).toBe(270_000);
      expect(statsDez.totalDespesasPrevistasCentavos).toBe(150_000);

      // Todas as 12 faturas pagas e sem saldo pendente
      expect(fats.filter((f) => f.situacao === 'paga')).toHaveLength(12);

      // Patrimônio conciliado em 31/12/2027: 720.000 (conciliação 31/08) + 4 aportes (set-dez = 440.000) = 1.160.000
      const serieCdi: PontoTaxaCdi[] = [
        { data: '2027-01-01', taxaAnualPercentual: 11.25 },
        { data: '2027-07-01', taxaAnualPercentual: 10.75 },
      ];
      const posDez = calcularPosicaoCdb(
        invs[0]!,
        aps,
        rgs,
        { serieHistoricaCdi: serieCdi },
        '2027-12-31'
      );
      expect(posDez.patrimonioConsideradoCentavos).toBe(1_160_000);
      expect(posDez.origemPatrimonio).toBe('banco_conciliado_ajustado');
      expect(posDez.estimativaSimplificada).toBe(false);

      // Backup e restauração integral de 12 meses (B01/B02/B14)
      const json = await exportarBackupJson(banco);
      const validacao = validarBackupJson(json);
      expect(validacao.erro).toBeUndefined(); expect(validacao.valido).toBe(true);

      await restaurarBackupSeguro(json, bancoRestaurado);
      expect(await bancoRestaurado.receitas.count()).toBe(24);
      expect(await bancoRestaurado.despesas.count()).toBe(38); // 36 realizadas + 1 prevista
      expect(await bancoRestaurado.aportes.count()).toBe(12);
      expect(await bancoRestaurado.pagamentosFatura.count()).toBe(12);
    } finally {
      await banco.delete();
      await bancoRestaurado.delete();
    }
  });
});
