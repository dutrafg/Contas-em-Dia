import { describe, expect, it, afterEach } from 'vitest';
import { ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import {
  criarDespesaComRecorrencia,
  criarReceitaComRecorrencia,
  excluirRecorrencia,
  gerarRecorrenciasMes,
  limparFalhasRecorrencia,
  obterFalhasRecorrencia,
  registrarFalhaRecorrencia,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import {
  exportarBackupJson,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';

const dbs: ContasDatabase[] = [];

async function criarDbIsolado(nome: string) {
  const db = new ContasDatabase(`${nome}-${Date.now()}-${Math.random()}`);
  dbs.push(db);
  await inicializarBancoLocal(db);
  return db;
}

afterEach(async () => {
  limparFalhasRecorrencia();
  while (dbs.length) {
    const db = dbs.pop()!;
    await db.delete();
  }
});

describe('R51–R52: Integridade financeira, recorrências atômicas e backup (C01, C02, C03, C08)', () => {
  it('C01: salvarRecorrencia com competenciasGeradas inicial não duplica aluguel em 2027-01', async () => {
    const db = await criarDbIsolado('c01-despesa');

    await criarDespesa(
      {
        descricao: 'Aluguel',
        valorCentavos: 120000,
        categoriaId: 'cat-moradia',
        data: '2027-01-05',
        formaPagamento: 'pix',
        tipo: 'fixa',
        situacao: 'realizada',
      },
      db
    );

    await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Aluguel',
        valorCentavos: 120000,
        diaMes: 5,
        ativa: true,
        inicioCompetencia: '2027-01',
        competenciasGeradas: ['2027-01'],
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      undefined,
      db
    );

    const geradas = await gerarRecorrenciasMes('2027-01', db);
    expect(geradas).toBe(0);

    const despesasJan = await db.despesas.where('competencia').equals('2027-01').toArray();
    expect(despesasJan).toHaveLength(1);
    expect(despesasJan[0]?.valorCentavos).toBe(120000);
  });

  it('C01 + C03: criarDespesaComRecorrencia é atômico, idempotente e trata fev/bissexto/virada de ano', async () => {
    const db = await criarDbIsolado('c01-c03-despesa');

    // Falha deliberada deve reverter integralmente (zero despesa e zero recorrência)
    await expect(
      criarDespesaComRecorrencia(
        {
          descricao: 'Aluguel',
          valorCentavos: 120000,
          categoriaId: 'cat-moradia',
          data: '2027-01-31',
          formaPagamento: 'pix',
          tipo: 'fixa',
          situacao: 'realizada',
        },
        db,
        { injetarFalhaTeste: true }
      )
    ).rejects.toThrow(/Falha simulada/);

    expect(await db.despesas.count()).toBe(0);
    expect(await db.recorrencias.count()).toBe(0);

    // Tentativa válida cria exatamente 1 despesa vinculada + 1 recorrência
    const { despesa, recorrencia } = await criarDespesaComRecorrencia(
      {
        descricao: 'Aluguel',
        valorCentavos: 120000,
        categoriaId: 'cat-moradia',
        data: '2027-01-31',
        formaPagamento: 'pix',
        tipo: 'fixa',
        situacao: 'realizada',
      },
      db
    );
    expect(despesa.recorrenciaId).toBe(recorrencia.id);
    expect(recorrencia.competenciasGeradas).toEqual(['2027-01']);

    // Reexecutar geração no mesmo mês e em múltiplas chamadas nunca duplica
    expect(await gerarRecorrenciasMes('2027-01', db)).toBe(0);
    expect(await db.despesas.where('competencia').equals('2027-01').count()).toBe(1);

    // Fevereiro 2027 (não bissexto -> dia 28)
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(1);
    const fev27 = await db.despesas.where('competencia').equals('2027-02').first();
    expect(fev27?.data).toBe('2027-02-28');
    expect(fev27?.situacao).toBe('prevista');

    // Excluir ocorrência de fev/2027 não deve recriá-la
    await db.despesas.delete(fev27!.id);
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(0);
    expect(await db.despesas.where('competencia').equals('2027-02').count()).toBe(0);

    // Virada de ano e fevereiro 2028 (ano bissexto -> dia 29)
    expect(await gerarRecorrenciasMes('2027-12', db)).toBe(1);
    expect(await gerarRecorrenciasMes('2028-01', db)).toBe(1);
    expect(await gerarRecorrenciasMes('2028-02', db)).toBe(1);
    const fev28 = await db.despesas.where('competencia').equals('2028-02').first();
    expect(fev28?.data).toBe('2028-02-29');
  });

  it('C01 + C03: criarReceitaComRecorrencia é atômico com reserva e idempotente', async () => {
    const db = await criarDbIsolado('c01-c03-receita');

    await expect(
      criarReceitaComRecorrencia(
        {
          descricao: 'Salário mensal',
          origem: 'salario',
          valorCentavos: 500000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        db,
        { injetarFalhaTeste: true }
      )
    ).rejects.toThrow(/Falha simulada/);

    expect(await db.receitas.count()).toBe(0);
    expect(await db.reservas.count()).toBe(0);
    expect(await db.recorrencias.count()).toBe(0);

    const { receita, recorrencia } = await criarReceitaComRecorrencia(
      {
        descricao: 'Salário mensal',
        origem: 'salario',
        valorCentavos: 500000,
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        situacao: 'recebida',
      },
      db
    );
    expect(receita.recorrenciaId).toBe(recorrencia.id);
    expect(receita.valorReservadoCentavos).toBe(50000);
    expect(await db.reservas.count()).toBe(1);

    // Não duplica em janeiro e gera prevista em fevereiro
    expect(await gerarRecorrenciasMes('2027-01', db)).toBe(0);
    expect(await gerarRecorrenciasMes('2027-02', db)).toBe(1);
    const recFev = await db.receitas.where('competencia').equals('2027-02').first();
    expect(recFev?.situacao).toBe('prevista');
    expect(recFev?.valorReservadoCentavos).toBe(0);
  });

  it('C08: registra e limpa falhas de recorrência automática para diagnóstico', () => {
    expect(obterFalhasRecorrencia()).toHaveLength(0);
    const falha = registrarFalhaRecorrencia('2027-03', new Error('Categoria removida'));
    expect(falha.competencia).toBe('2027-03');
    expect(falha.mensagem).toContain('Categoria removida');
    expect(obterFalhasRecorrencia()).toHaveLength(1);
    limparFalhasRecorrencia();
    expect(obterFalhasRecorrencia()).toHaveLength(0);
  });

  it('C02: excluir recorrência de despesa e receita após gerar ocorrências mantém backup válido e restaurável', async () => {
    const db = await criarDbIsolado('c02-completo');

    const { recorrencia: recDesp } = await criarDespesaComRecorrencia(
      {
        descricao: 'Internet Fibra',
        valorCentavos: 12000,
        categoriaId: 'cat-moradia',
        data: '2027-01-10',
        formaPagamento: 'pix',
        tipo: 'fixa',
        situacao: 'realizada',
      },
      db
    );
    const { recorrencia: recRec } = await criarReceitaComRecorrencia(
      {
        descricao: 'Salário Base',
        origem: 'salario',
        valorCentavos: 400000,
        dataPrevista: '2027-01-05',
        dataRecebimento: '2027-01-05',
        situacao: 'recebida',
      },
      db
    );

    await gerarRecorrenciasMes('2027-02', db);
    await excluirRecorrencia(recDesp.id, db);
    await excluirRecorrencia(recRec.id, db);

    // Ocorrências históricas preservadas e desvinculadas
    const despesas = await db.despesas.toArray();
    const receitas = await db.receitas.toArray();
    expect(despesas).toHaveLength(2);
    expect(receitas).toHaveLength(2);
    expect(despesas.every((d) => d.recorrenciaId === undefined)).toBe(true);
    expect(receitas.every((r) => r.recorrenciaId === undefined)).toBe(true);

    const json = await exportarBackupJson(db);
    const validacao = validarBackupJson(json);
    expect(validacao.valido).toBe(true);

    const dbDestino = await criarDbIsolado('c02-destino-completo');
    await restaurarBackupSeguro(json, dbDestino);
    expect(await dbDestino.despesas.count()).toBe(2);
    expect(await dbDestino.receitas.count()).toBe(2);
    expect(await dbDestino.recorrencias.count()).toBe(0);
  });
});
