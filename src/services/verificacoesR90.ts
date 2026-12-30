// Cenários sintéticos compartilhados entre Vitest e a Central de Diagnóstico.
import { criarBancoIsolado, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  registrarCompraCartao,
  pagarFatura,
  estornarCompraCartao,
  estornarParcialCompraCartao,
} from '@/data/repositories/cartaoRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import {
  registrarRetiradaEmergencia,
  criarInvestimentoCdb,
  conciliarSaldoBanco,
  registrarReposicaoEmergencia,
} from '@/data/repositories/investimentoRepository';
import { calcularHorizonteFinanceiro } from '@/domain/finance/projecoes';
import { calcularCompromissosAte, calcularSaldoAte } from '@/domain/finance/saldo';
import {
  calcularResumoCartao,
  calcularCompetenciaPrimeiraParcela,
  calcularCompromissosFuturosCartoes,
} from '@/domain/finance/cartoes';
import { montarAgendaMensal } from '@/domain/finance/estatisticas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { reinicializarBaseFinanceira } from '@/data/repositories/configuracaoRepository';
import { calcularFechamentoMensal } from '@/domain/finance/fechamentoMensal';
import {
  exportarBackupJson,
  validarBackupJson,
  restaurarBackupSeguro,
  obterRevisaoBanco,
} from '@/services/backupService';

async function isolado<T>(fn: (b: ContasDatabase) => Promise<T>) {
  const banco = criarBancoIsolado('r90_' + crypto.randomUUID());
  try {
    await inicializarBancoLocal(banco);
    return await fn(banco);
  } finally {
    await banco.delete();
  }
}

/** Valores monetários conhecidos independentemente das fórmulas em teste. */
function igual(real: unknown, esperado: unknown) {
  if (real !== esperado)
    throw new Error('Cenário sintético: resultado diferente do oráculo.');
}

async function ler(b: ContasDatabase) {
  return {
    receitas: await b.receitas.toArray(),
    despesas: await b.despesas.toArray(),
    reservas: await b.reservas.toArray(),
    aportes: await b.aportes.toArray(),
    resgates: await b.resgates.toArray(),
    faturas: await b.faturas.toArray(),
    comprasCartao: await b.comprasCartao.toArray(),
    parcelasCartao: await b.parcelasCartao.toArray(),
    pagamentosFatura: await b.pagamentosFatura.toArray(),
    emergencias: await b.emergencias.toArray(),
    cartoes: await b.cartoes.toArray(),
    categorias: await b.categorias.toArray(),
  };
}
async function cartao(b: ContasDatabase, nome = 'Teste') {
  return criarCartao(
    {
      nome,
      instituicao: 'Teste',
      limiteBancarioCentavos: 1000000,
      limitePessoalCentavos: 100000,
      diaFechamento: 20,
      diaVencimento: 25,
      cor: '#0066cc',
    },
    b
  );
}
async function compra(b: ContasDatabase, id: string, valor: number, data: string) {
  return registrarCompraCartao(
    {
      cartaoId: id,
      descricao: 'Compra teste',
      valorTotalCentavos: valor,
      quantidadeParcelas: 1,
      dataCompra: data,
      categoriaId: 'cat-mercado',
    },
    b
  );
}
async function despesa(
  b: ContasDatabase,
  valor: number,
  tipo: 'fixa' | 'variavel',
  data: string,
  situacao: 'realizada' | 'prevista' = 'realizada'
) {
  return criarDespesa(
    {
      descricao: 'Despesa teste',
      valorCentavos: valor,
      categoriaId: 'cat-mercado',
      data,
      formaPagamento: 'pix',
      tipo,
      situacao,
    },
    b
  );
}

/** Cenário 1.1: salário 5 mil, aluguel 1500, gasto 50. Um único gasto variável não se extrapola. */
export async function verificarProjecaoR90() {
  return isolado(async (b) => {
    await criarReceita(
      {
        descricao: 'Salário teste',
        origem: 'salario',
        valorCentavos: 500000,
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        situacao: 'recebida',
      },
      b
    );
    await despesa(b, 150000, 'fixa', '2027-01-05');
    await despesa(b, 5000, 'variavel', '2027-01-05');
    const h = calcularHorizonteFinanceiro(await ler(b), '2027-01', '2027-01-05');
    igual(h.saldoAntesCompromissos, 295000);
    igual(h.saldoProjetado, 295000);
    igual(h.projecao.confiavel, false);
    // Segundo gasto variável de R$ 50: ritmo 20/dia, faltam 26 dias = R$ 520.
    await despesa(b, 5000, 'variavel', '2027-01-05');
    // Parcela futura de 10 mil: compromisso único; variável prevista de 30 reais já cobre parte do ritmo.
    const c = await cartao(b);
    await compra(b, c.id, 10000, '2027-01-04');
    await despesa(b, 3000, 'variavel', '2027-01-15', 'prevista');
    const h2 = calcularHorizonteFinanceiro(await ler(b), '2027-01', '2027-01-05');
    igual(h2.compromissos, 13000);
    igual(h2.saldoProjetado, 228000); // 290000 - 13000 - 49000
    igual(h2.projecao.confiavel, true);
    return {
      observado: '295.000c; cenário com ritmo e compromissos: 228.000c',
      evidencia:
        'Banco isolado e oráculo aritmético; contas fixas/faturas não extrapoladas.',
    };
  });
}

/** Cenário 1.2: pagamento antecipado não muda competência, inclusive no dia do fechamento. */
export async function verificarFaturaAntecipadaR90() {
  return isolado(async (b) => {
    const c = await cartao(b);
    const primeira = await compra(b, c.id, 10000, '2027-01-04');
    const id = primeira.parcelas[0]!.faturaId;
    await pagarFatura(id, 10000, '2027-01-10', 'pix', b);
    const retro = await compra(b, c.id, 5000, '2027-01-05');
    igual(retro.parcelas[0]!.faturaId, id);
    igual((await b.faturas.get(id))?.situacao, 'parcial');
    const { faturas, parcelasCartao, pagamentosFatura } = await ler(b);
    igual(
      calcularResumoCartao(c, faturas, parcelasCartao, pagamentosFatura, '2027-01')
        .saldoRestanteFaturaAtualCentavos,
      5000
    );
    igual(calcularCompetenciaPrimeiraParcela('2027-01-20', 20), '2027-01');
    igual(calcularCompetenciaPrimeiraParcela('2027-01-21', 20), '2027-02');
    return {
      observado: 'Janeiro, saldo adicional de 5.000c; fechamento inclusivo mantido',
      evidencia: 'Criação e pagamento reais no IndexedDB isolado, datas de fronteira.',
    };
  });
}

/** Cenário 1.3: estorno seguido de crédito e pagamento líquido, sem contaminar outro cartão. */
export async function verificarCreditoR90() {
  return isolado(async (b) => {
    const c = await cartao(b),
      outro = await cartao(b, 'Outro');
    const a = await compra(b, c.id, 10000, '2027-01-05');
    await pagarFatura(a.parcelas[0]!.faturaId, 10000, '2027-01-10', 'pix', b);
    const fev = await compra(b, c.id, 20000, '2027-02-03');
    await compra(b, c.id, 3000, '2027-03-03');
    await compra(b, outro.id, 1000, '2027-02-03');
    await estornarParcialCompraCartao(a.compra.id, 4000, b, '2027-02-04');
    let dados = await ler(b);
    igual(
      calcularResumoCartao(
        c,
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        '2027-02'
      ).saldoRestanteFaturaAtualCentavos,
      16000
    );
    await estornarCompraCartao(a.compra.id, b, '2027-02-05');
    await estornarCompraCartao(a.compra.id, b, '2027-02-05'); // idempotente
    dados = await ler(b);
    igual(
      calcularResumoCartao(
        c,
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        '2027-02'
      ).saldoRestanteFaturaAtualCentavos,
      10000
    );
    igual(
      calcularResumoCartao(
        outro,
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        '2027-02'
      ).saldoRestanteFaturaAtualCentavos,
      1000
    );
    igual(calcularCompromissosAte(dados, '2027-02', '2027-02-03').totalCentavos, 21000);
    igual(calcularCompromissosAte(dados, '2027-02', '2027-02-05').totalCentavos, 11000);
    igual(
      montarAgendaMensal(
        '2027-02',
        '2027-02-05',
        [],
        [],
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        dados.comprasCartao
      ).find((i) => i.id === 'ag-fat-' + fev.parcelas[0]!.faturaId)?.valorCentavos,
      10000
    );
    let rejeitado = false;
    try {
      await pagarFatura(fev.parcelas[0]!.faturaId, 10001, '2027-02-06', 'pix', b);
    } catch {
      rejeitado = true;
    }
    igual(rejeitado, true);
    await pagarFatura(fev.parcelas[0]!.faturaId, 10000, '2027-02-06', 'pix', b);
    dados = await ler(b);
    const resumo = calcularResumoCartao(
      c,
      dados.faturas,
      dados.parcelasCartao,
      dados.pagamentosFatura,
      '2027-02'
    );
    igual(resumo.saldoRestanteFaturaAtualCentavos, 0);
    igual(resumo.creditoTotalCartaoCentavos, 0);
    igual(resumo.comprometidoTotalAbertoCentavos, 3000);
    const futuros = calcularCompromissosFuturosCartoes(
      dados.faturas,
      dados.parcelasCartao,
      dados.pagamentosFatura,
      '2027-02',
      2
    );
    igual(futuros[0]?.totalCentavos, 1000);
    igual(futuros[1]?.totalCentavos, 3000);
    igual(await b.pagamentosFatura.count(), 2);
    igual(validarBackupJson(await exportarBackupJson(b)).valido, true);
    return {
      observado:
        'Fevereiro: 20.000c → 10.000c → quitado. Março: 3.000c; outro cartão intacto.',
      evidencia:
        'Estorno parcial, integral, repetido; corte, agenda, limite de pagamento e backup validados.',
    };
  });
}

/** Transferência externa é caixa, não salário; reposição é movimento datado, não despesa. */
export async function verificarEmergenciaR90() {
  return isolado(async (b) => {
    const em = await registrarRetiradaEmergencia(
      {
        dataRetirada: '2027-01-05',
        valorRetiradoCentavos: 50000,
        motivo: 'Teste',
        origemReserva: 'externa_pre_2027',
        transferidaAoCaixa: true,
      },
      b
    );
    await despesa(b, 20000, 'variavel', '2027-01-06');
    await registrarReposicaoEmergencia(em.id, 10000, b, '2027-02-02');
    await registrarRetiradaEmergencia(
      {
        dataRetirada: '2027-01-07',
        valorRetiradoCentavos: 70000,
        motivo: 'Informativo',
        origemReserva: 'reserva_2027',
      },
      b
    );
    const dados = await ler(b);
    igual(calcularSaldoAte(dados, '2027-01-31').saldoEfetivoCentavos, 30000);
    igual(calcularSaldoAte(dados, '2027-02-02').saldoEfetivoCentavos, 20000);
    igual(calcularSaldoAte(dados, '2026-12-31').saldoEfetivoCentavos, 0);
    igual(dados.receitas.length, 0);
    igual(
      calcularFechamentoMensal({ ...dados, competencia: '2027-01' })
        .resultadoCaixaMesCentavos,
      30000
    );
    igual(
      calcularFechamentoMensal({ ...dados, competencia: '2027-02' })
        .resultadoCaixaMesCentavos,
      -10000
    );
    const backup = await exportarBackupJson(b);
    igual(validarBackupJson(backup).valido, true);
    await isolado(async (destino) => {
      await restaurarBackupSeguro(backup, destino, {
        revisaoEsperada: await obterRevisaoBanco(destino),
      });
      igual(
        calcularSaldoAte(await ler(destino), '2027-02-02').saldoEfetivoCentavos,
        20000
      );
    });
    return {
      observado: 'Jan: 30.000c; Fev: 20.000c; receitas zero',
      evidencia:
        'Transferências, reposição datada, retirada informativa e restauração real em dois bancos isolados.',
    };
  });
}

/** R91–R100: corte financeiro não antecipa recebimentos/despesas. */
export async function verificarFechamentoR100() {
  return isolado(async (b) => {
    for (const [valor, data, origem] of [
      [100000, '2027-01-05', 'salario'],
      [50000, '2027-01-25', 'personal'],
    ] as const) {
      await criarReceita(
        {
          descricao: 'Receita teste',
          origem,
          valorCentavos: valor,
          dataPrevista: data,
          dataRecebimento: data,
          situacao: 'recebida',
        },
        b
      );
    }
    await despesa(b, 5000, 'variavel', '2027-01-06');
    await despesa(b, 10000, 'variavel', '2027-01-26');
    const base = await ler(b);
    const f = calcularFechamentoMensal({
      ...base,
      competencia: '2027-01',
      dataReferencia: '2027-01-10',
    });
    igual(f.receitasRecebidasCentavos, 100000);
    igual(f.receitasPrevistasCentavos, 50000);
    igual(f.despesasPagasCentavos, 5000);
    igual(f.compromissosPendentesCentavos, 10000);
    igual(f.reservaObrigatoriaCentavos, 10000);
    igual(f.resultadoCaixaMesCentavos, 95000);
    igual(calcularSaldoAte(base, '2027-01-10').saldoEfetivoCentavos, 95000);
    const completo = calcularFechamentoMensal({ ...base, competencia: '2027-01' });
    igual(completo.reservaObrigatoriaCentavos, 25000);
    igual(completo.resultadoCaixaMesCentavos, 135000);
    return {
      observado: '95.000c no corte; 135.000c no fim; reserva 10.000c/25.000c',
      evidencia:
        'Oráculo independente e comparação com saldo acumulado; salário 10%, personal 30%.',
    };
  });
}

export async function verificarCdbLegadoR100() {
  return isolado(async (b) => {
    const inv = await criarInvestimentoCdb(
      {
        nome: 'CDB anterior à edição',
        percentualCdi: 100,
        dataInicio: '2027-01-01',
        liquidez: 'diaria',
      },
      b
    );
    await conciliarSaldoBanco(inv.id, 123456, '2027-01-05', 'liquido', b);
    const verificar = async () => {
      const base = await ler(b);
      const registro = await b.investimentos.get(inv.id);
      if (!registro) throw new Error('CDB ausente');
      igual(
        calcularPosicaoCdb(registro, base.aportes, base.resgates, undefined, '2027-01-05')
          .patrimonioConsideradoCentavos,
        123456
      );
      igual(calcularSaldoAte(base, '2027-01-05').saldoEfetivoCentavos, 0);
      igual(base.aportes.length, 0);
      igual(base.receitas.length, 0);
      igual(base.reservas.length, 0);
    };
    await verificar();
    const json = await exportarBackupJson(b);
    igual(validarBackupJson(json).valido, true);
    await restaurarBackupSeguro(json, b);
    await verificar();
    return {
      observado: '123.456c patrimônio; caixa, receitas e aportes zero',
      evidencia: 'Conciliação líquida e restauração reais em IndexedDB isolado.',
    };
  });
}

export async function verificarResetR100() {
  return isolado(async (b) => {
    await despesa(b, 10000, 'variavel', '2027-01-05');
    const rev = await obterRevisaoBanco(b);
    const json = await exportarBackupJson(b);
    igual(validarBackupJson(json).valido, true);
    await despesa(b, 5000, 'variavel', '2027-01-06');
    let bloqueou = false;
    try {
      await reinicializarBaseFinanceira(b, rev);
    } catch {
      bloqueou = true;
    }
    igual(bloqueou, true);
    igual(await b.despesas.count(), 2);
    await reinicializarBaseFinanceira(b, await obterRevisaoBanco(b));
    igual(await b.despesas.count(), 0);
    igual((await b.configuracoes.get('principal'))?.percentualReservaSalario, 10);
    igual((await b.configuracoes.get('principal'))?.percentualReservaPersonal, 30);
    if (!(await b.categorias.count())) throw new Error('Categorias padrão ausentes');
    await restaurarBackupSeguro(json, b);
    igual(await b.despesas.count(), 1);
    return {
      observado: 'Reset obsoleto bloqueado; base zerada; backup recuperado',
      evidencia: 'Transações reais, revisão concorrente e regras padrão 10%/30%.',
    };
  });
}
