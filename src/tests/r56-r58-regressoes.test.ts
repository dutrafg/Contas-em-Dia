import { describe, it, expect } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarDespesa, atualizarDespesa } from '@/data/repositories/despesaRepository';
import { criarCartao } from '@/data/repositories/cartaoRepository';
import {
  salvarRecorrencia,
  gerarRecorrenciasMes,
  criarDespesaComRecorrencia,
  excluirRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { confirmarRecebimentoReceita } from '@/data/repositories/receitaRepository';
import { exportarBackupJson, validarBackupJson } from '@/services/backupService';
import { separarMercadoMes, calcularAnaliseMercado } from '@/domain/finance/mercado';

const desp = {
  descricao: 'Mercado',
  valorCentavos: 120000,
  categoriaId: 'cat-mercado',
  data: '2027-01-10',
  formaPagamento: 'pix' as const,
  tipo: 'fixa' as const,
  situacao: 'prevista' as const,
};
describe('R56–R58 regressões de auditoria', () => {
  it('preserva C01/C02: sem duplicata e backup válido após exclusão', async () => {
    const db = criarBancoIsolado('r58-1');
    await inicializarBancoLocal(db);
    try {
      const { recorrencia } = await criarDespesaComRecorrencia(desp, db);
      expect(await gerarRecorrenciasMes('2027-01', db)).toBe(0);
      await excluirRecorrencia(recorrencia.id, db);
      expect(await db.despesas.count()).toBe(1);
      expect(validarBackupJson(await exportarBackupJson(db)).valido).toBe(true);
    } finally {
      await db.delete();
    }
  });
  it('D01: atraso de janeiro não suprime fevereiro; reserva calculada uma vez', async () => {
    const db = criarBancoIsolado('r58-2');
    await inicializarBancoLocal(db);
    try {
      const regra = await salvarRecorrencia(
        {
          tipoRegistro: 'receita',
          descricao: 'Salário',
          valorCentavos: 300000,
          diaMes: 25,
          ativa: true,
          inicioCompetencia: '2027-01',
          origemReceita: 'salario',
        },
        undefined,
        db
      );
      await gerarRecorrenciasMes('2027-01', db);
      await confirmarRecebimentoReceita(regra.id + '-2027-01', '2027-02-01', db);
      expect(await gerarRecorrenciasMes('2027-02', db)).toBe(1);
      expect(await gerarRecorrenciasMes('2027-02', db)).toBe(0);
      expect(await db.receitas.count()).toBe(2);
      expect(await db.reservas.count()).toBe(1);
      expect((await db.reservas.toArray())[0]?.valorObrigatorioCentavos).toBe(30000);
      expect(validarBackupJson(await exportarBackupJson(db)).valido).toBe(true);
    } finally {
      await db.delete();
    }
  });
  it('D02: previsão editável, conversão atômica parcelada, confirmação concorrente, backup íntegro', async () => {
    const db = criarBancoIsolado('r58-3');
    await inicializarBancoLocal(db);
    try {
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
        db
      );
      const prevista = await criarDespesa(
        { ...desp, formaPagamento: 'credito', cartaoId: cartao.id },
        db
      );
      const editada = await atualizarDespesa(
        { ...prevista, descricao: 'Compra prevista' },
        db
      );
      expect(await db.comprasCartao.count()).toBe(0);
      const tentativas = await Promise.allSettled([
        atualizarDespesa({ ...editada, situacao: 'realizada' }, db, 2),
        atualizarDespesa({ ...editada, situacao: 'realizada' }, db, 2),
      ]);
      expect(tentativas.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await db.comprasCartao.count()).toBe(1);
      expect(await db.despesas.count()).toBe(1);
      expect(await db.faturas.count()).toBe(2);
      expect((await db.despesas.get(prevista.id))?.situacao).toBe('realizada');
      expect(
        (await db.parcelasCartao.toArray()).reduce((s, p) => s + p.valorCentavos, 0)
      ).toBe(120000);
      expect(validarBackupJson(await exportarBackupJson(db)).valido).toBe(true);
    } finally {
      await db.delete();
    }
  });
  it('D03: realizadas futuras e previsões não entram no gasto efetivo; mês e categoria corretos', async () => {
    const db = criarBancoIsolado('r58-4');
    await inicializarBancoLocal(db);
    try {
      await criarDespesa({ ...desp, valorCentavos: 10000, situacao: 'realizada' }, db);
      await criarDespesa(
        { ...desp, valorCentavos: 20000, data: '2027-01-20', situacao: 'realizada' },
        db
      );
      await criarDespesa({ ...desp, valorCentavos: 30000 }, db);
      await criarDespesa({ ...desp, valorCentavos: 40000, data: '2027-02-01' }, db);
      const todos = await db.despesas.toArray();
      expect(separarMercadoMes(todos, '2027-01', '2027-01-15')).toMatchObject({
        realizadoCentavos: 10000,
        previstoCentavos: 50000,
      });
      expect(
        calcularAnaliseMercado(todos, 100000, '2027-01', 15).avaliacao.gastoCentavos
      ).toBe(10000);
    } finally {
      await db.delete();
    }
  });
});
