import { afterEach, describe, expect, it } from 'vitest';
import { criarBancoIsolado, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  estornarCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import { atualizarConfiguracao } from '@/data/repositories/configuracaoRepository';
import {
  criarInvestimentoCdb,
  registrarAporte,
  registrarReposicaoEmergencia,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import {
  confirmarRecebimentoReceita,
  criarReceita,
} from '@/data/repositories/receitaRepository';
import {
  calcularCompetenciaPrimeiraParcela,
  calcularResumoCartao,
  gerarPlanoParcelas,
} from '@/domain/finance/cartoes';
import { resumirEmergencias } from '@/domain/finance/emergencia';
import {
  calcularAliquotaIOF,
  calcularAliquotaIR,
  calcularPosicaoCdb,
} from '@/domain/finance/investimentos';
import { avaliarLimite, simularImpactoLimite } from '@/domain/finance/limites';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { calcularProjecaoMensal } from '@/domain/finance/projecoes';

const bancos: ContasDatabase[] = [];

afterEach(async () => {
  while (bancos.length > 0) {
    const b = bancos.pop();
    if (b) await b.delete();
  }
});

describe('Regras financeiras completas (R03–R08)', () => {
  it('calcula reservas 10%/30% somente ao confirmar e preserva histórico após alteração', async () => {
    const banco = criarBancoIsolado(`rec_${Date.now()}`);
    bancos.push(banco);
    await inicializarBancoLocal(banco);

    const prevista = await criarReceita(
      {
        descricao: 'Salário Jan/2027',
        origem: 'salario',
        valorCentavos: 300000,
        dataPrevista: '2027-01-05',
        situacao: 'prevista',
      },
      banco
    );
    expect(prevista.valorReservadoCentavos).toBe(0);
    expect(await banco.reservas.count()).toBe(0);

    const confirmada = await confirmarRecebimentoReceita(
      prevista.id,
      '2027-01-05',
      banco
    );
    expect(confirmada.valorReservadoCentavos).toBe(30000);
    expect(await banco.reservas.count()).toBe(1);

    const personal = await criarReceita(
      {
        descricao: 'Aluno A',
        origem: 'personal',
        valorCentavos: 50000,
        dataPrevista: '2027-01-10',
        dataRecebimento: '2027-01-10',
        situacao: 'recebida',
      },
      banco
    );
    expect(personal.valorReservadoCentavos).toBe(15000);

    // Alteração futura não pode modificar retroativamente os registros já salvos
    await atualizarConfiguracao({ percentualReservaSalario: 15 }, banco);
    const relida = await banco.receitas.get(prevista.id);
    expect(relida?.percentualReservaAplicado).toBe(10);
    expect(relida?.valorReservadoCentavos).toBe(30000);
  });

  it('separa fechamento de cartão, parcela em 18x, não duplica despesa no pagamento e estorna corretamente', async () => {
    const banco = criarBancoIsolado(`card_${Date.now()}`);
    bancos.push(banco);
    await inicializarBancoLocal(banco);

    expect(calcularCompetenciaPrimeiraParcela('2027-01-15', 15)).toBe('2027-01');
    expect(calcularCompetenciaPrimeiraParcela('2027-01-16', 15)).toBe('2027-02');

    const plano18 = gerarPlanoParcelas(100000, 18, '2027-01-20', 15);
    expect(plano18).toHaveLength(18);
    expect(plano18[0]?.competencia).toBe('2027-02');
    expect(plano18[17]?.competencia).toBe('2028-07');
    expect(plano18.reduce((acc, p) => acc + p.valorCentavos, 0)).toBe(100000);

    const cartao = await criarCartao(
      {
        nome: 'Inter',
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 500000,
        limitePessoalCentavos: 150000,
        diaFechamento: 15,
        diaVencimento: 25,
        cor: '#ea580c',
      },
      banco
    );

    const { compra, parcelas } = await registrarCompraCartao(
      {
        cartaoId: cartao.id,
        descricao: 'Mercado no crédito',
        valorTotalCentavos: 60000,
        quantidadeParcelas: 1,
        dataCompra: '2027-01-10',
        categoriaId: CATEGORIA_MERCADO_ID,
      },
      banco
    );

    expect(await banco.despesas.count()).toBe(1);
    const faturaId = parcelas[0]!.faturaId;

    // Pagamento parcial + complementar não duplicam despesas
    await pagarFatura(faturaId, 20000, '2027-01-20', 'pix', banco);
    let fatura = await banco.faturas.get(faturaId);
    expect(fatura?.situacao).toBe('parcial');

    await pagarFatura(faturaId, 40000, '2027-01-25', 'pix', banco);
    fatura = await banco.faturas.get(faturaId);
    expect(fatura?.situacao).toBe('paga');
    expect(await banco.despesas.count()).toBe(1);

    const resumo = calcularResumoCartao(
      cartao,
      await banco.faturas.toArray(),
      await banco.parcelasCartao.toArray(),
      await banco.pagamentosFatura.toArray(),
      '2027-01'
    );
    expect(resumo.saldoRestanteFaturaAtualCentavos).toBe(0);

    await estornarCompraCartao(compra.id, banco);
    expect(await banco.despesas.count()).toBe(0);
  });

  it('classifica limites inteligentes, simula impacto e protege projeções no início do mês', () => {
    expect(avaliarLimite(7400, 10000).estado).toBe('dentro');
    expect(avaliarLimite(7500, 10000).estado).toBe('atencao');
    expect(avaliarLimite(8999, 10000).estado).toBe('atencao');
    expect(avaliarLimite(9000, 10000).estado).toBe('proximo');
    expect(avaliarLimite(10000, 10000).estado).toBe('atingido');
    expect(avaliarLimite(10001, 10000).estado).toBe('excedido');

    const impacto = simularImpactoLimite(8000, 2500, 10000);
    expect(impacto.estado).toBe('excedido');

    const projInicioMes = calcularProjecaoMensal({
      competencia: '2027-01',
      diaReferencia: 2,
      receitasConfirmadasCentavos: 300000,
      receitasPrevistasPendentesCentavos: 0,
      reservasObrigatoriasCentavos: 30000,
      despesasRealizadasCentavos: 50000,
      despesasPrevistasPendentesCentavos: 0,
      despesasVariaveisRealizadasCentavos: 50000,
      quantidadeDespesasVariaveisRealizadas: 1,
      despesasVariaveisPrevistasCentavos: 0,
    });
    expect(projInicioMes.confiavel).toBe(false);
    expect(projInicioMes.projecaoFechamentoDespesasCentavos).toBeNull();
  });

  it('calcula CDB Banco Inter (IR/IOF) e controla reserva de emergência separada', async () => {
    expect(calcularAliquotaIR(100)).toBe(22.5);
    expect(calcularAliquotaIR(200)).toBe(20);
    expect(calcularAliquotaIR(500)).toBe(17.5);
    expect(calcularAliquotaIR(800)).toBe(15);
    expect(calcularAliquotaIOF(1)).toBe(96);
    expect(calcularAliquotaIOF(29)).toBe(3);
    expect(calcularAliquotaIOF(30)).toBe(0);

    const banco = criarBancoIsolado(`inv_${Date.now()}`);
    bancos.push(banco);
    await inicializarBancoLocal(banco);

    const cdb = await criarInvestimentoCdb(
      {
        nome: 'CDB Inter 100% CDI',
        percentualCdi: 100,
        dataInicio: '2027-01-04',
        liquidez: 'diaria',
      },
      banco
    );
    await registrarAporte(
      {
        investimentoId: cdb.id,
        data: '2027-01-04',
        valorCentavos: 100000,
        origemRecurso: 'reserva_salario',
      },
      banco
    );

    const semCdi = calcularPosicaoCdb(
      cdb,
      await banco.aportes.toArray(),
      [],
      undefined,
      '2027-07-04'
    );
    expect(semCdi.possuiEstimativa).toBe(false);
    expect(semCdi.patrimonioConsideradoCentavos).toBe(100000);

    const comCdi = calcularPosicaoCdb(
      cdb,
      await banco.aportes.toArray(),
      [],
      11.25,
      '2027-07-04'
    );
    expect(comCdi.possuiEstimativa).toBe(true);
    expect(comCdi.rendimentoLiquidoEstimadoCentavos).toBeGreaterThan(0);

    const emg = await registrarRetiradaEmergencia(
      {
        dataRetirada: '2027-01-12',
        valorRetiradoCentavos: 30000,
        motivo: 'Consulta médica',
        origemReserva: 'externa_pre_2027',
      },
      banco
    );
    await registrarReposicaoEmergencia(emg.id, 10000, banco);
    const resumoEmg = resumirEmergencias(await banco.emergencias.toArray(), '2027-01');
    expect(resumoEmg.retiradasMes).toBe(1);
    expect(resumoEmg.valorPendenteReposicaoCentavos).toBe(20000);
    expect(await banco.receitas.count()).toBe(0);
  });
});
