import { afterEach, describe, expect, it } from 'vitest';
import { ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarCartao } from '@/data/repositories/cartaoRepository';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import {
  COMPETENCIA_INICIAL_2027,
  deslocarCompetencia,
  estaNaEdicaoAtual,
} from '@/domain/finance/date';
import { simularImpactoLimite } from '@/domain/finance/limites';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { obterPercentualReservaPadrao } from '@/domain/finance/receitas';

const dbs: ContasDatabase[] = [];

async function criarDbIsolado(nome: string) {
  const db = new ContasDatabase(`${nome}-${Date.now()}-${Math.random()}`);
  dbs.push(db);
  await inicializarBancoLocal(db);
  return db;
}

afterEach(async () => {
  while (dbs.length) {
    const db = dbs.pop()!;
    await db.delete();
  }
});

describe('R53: Simplificação funcional e correções C04–C10', () => {
  it('C05: cálculo do limite de mercado separa despesas realizadas de previstas por competência', async () => {
    const db = await criarDbIsolado('c05-mercado');
    await criarDespesa(
      {
        descricao: 'Compra realizada jan',
        valorCentavos: 40000,
        categoriaId: CATEGORIA_MERCADO_ID,
        data: '2027-01-10',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      db
    );
    await criarDespesa(
      {
        descricao: 'Compra prevista jan',
        valorCentavos: 30000,
        categoriaId: CATEGORIA_MERCADO_ID,
        data: '2027-01-25',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'prevista',
      },
      db
    );

    const todasJan = await db.despesas.where('competencia').equals('2027-01').toArray();
    const realizadoJan = todasJan
      .filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID && d.situacao === 'realizada')
      .reduce((acc, d) => acc + d.valorCentavos, 0);
    const previstoJan = todasJan
      .filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID && d.situacao === 'prevista')
      .reduce((acc, d) => acc + d.valorCentavos, 0);

    expect(realizadoJan).toBe(40000);
    expect(previstoJan).toBe(30000);

    // Simulação de nova compra realizada de R$ 200 sobre limite de R$ 1.000 deve resultar em 60%, não 90%
    const impacto = simularImpactoLimite(realizadoJan, 20000, 100000);
    expect(impacto.gastoCentavos).toBe(60000);
    expect(impacto.percentual).toBe(60);
    expect(impacto.estado).toBe('dentro');
  });

  it('C07: despesa prevista no crédito é persistida como prevista sem gerar compra realizada na fatura', async () => {
    const db = await criarDbIsolado('c07-credito-prevista');
    const cartao = await criarCartao(
      {
        nome: 'Inter Black',
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 500000,
        limitePessoalCentavos: 150000,
        diaFechamento: 15,
        diaVencimento: 25,
        cor: '#ea580c',
      },
      db
    );

    const desp = await criarDespesa(
      {
        descricao: 'Compra planejada no crédito',
        valorCentavos: 25000,
        categoriaId: 'cat-compras',
        data: '2027-02-20',
        formaPagamento: 'credito',
        cartaoId: cartao.id,
        tipo: 'variavel',
        situacao: 'prevista',
      },
      db
    );

    expect(desp.situacao).toBe('prevista');
    expect(desp.compraCartaoId).toBeUndefined();
    expect(await db.comprasCartao.count()).toBe(0);
    expect(await db.faturas.count()).toBe(0);

    // Já uma despesa realizada no crédito sem compraCartaoId continua bloqueada
    await expect(
      criarDespesa(
        {
          descricao: 'Realizada sem compra',
          valorCentavos: 10000,
          categoriaId: 'cat-compras',
          data: '2027-01-10',
          formaPagamento: 'credito',
          tipo: 'variavel',
          situacao: 'realizada',
        },
        db
      )
    ).rejects.toThrow(/Selecione um cartão/);
  });

  it('C09: datas anteriores a 2027-01-01 são rejeitadas e competência mínima é 2027-01', () => {
    expect(COMPETENCIA_INICIAL_2027).toBe('2027-01');
    expect(estaNaEdicaoAtual('2026-12-31')).toBe(false);
    expect(estaNaEdicaoAtual('2027-01-01')).toBe(true);
    const anterior = deslocarCompetencia('2027-01', -1);
    expect(anterior < COMPETENCIA_INICIAL_2027).toBe(true);
  });

  it('C10: percentuais de reserva configurados refletem em novas receitas sem alterar histórico', async () => {
    const db = await criarDbIsolado('c10-percentuais');
    const recAntiga = await criarReceita(
      {
        descricao: 'Salário Jan',
        origem: 'salario',
        valorCentavos: 500000,
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        situacao: 'recebida',
      },
      db
    );
    expect(recAntiga.percentualReservaAplicado).toBe(10);
    expect(recAntiga.valorReservadoCentavos).toBe(50000);

    const cfg = await db.configuracoes.get('principal');
    await db.configuracoes.put({
      ...cfg!,
      percentualReservaSalario: 15,
      percentualReservaPersonal: 35,
    });
    const cfgAtual = (await db.configuracoes.get('principal'))!;
    expect(obterPercentualReservaPadrao('salario', cfgAtual)).toBe(15);
    expect(obterPercentualReservaPadrao('personal', cfgAtual)).toBe(35);

    const recNova = await criarReceita(
      {
        descricao: 'Salário Fev',
        origem: 'salario',
        valorCentavos: 500000,
        dataPrevista: '2027-02-05',
        dataRecebimento: '2027-02-05',
        situacao: 'recebida',
      },
      db
    );
    expect(recNova.percentualReservaAplicado).toBe(15);
    expect(recNova.valorReservadoCentavos).toBe(75000);
    // Histórico intacto
    const antigaLida = await db.receitas.get(recAntiga.id);
    expect(antigaLida?.percentualReservaAplicado).toBe(10);
    expect(antigaLida?.valorReservadoCentavos).toBe(50000);
  });
});
