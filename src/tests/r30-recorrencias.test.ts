import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  excluirRecorrencia,
  gerarRecorrenciasMes,
  preverEdicaoOcorrenciasFuturas,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { atualizarDespesa, excluirDespesa } from '@/data/repositories/despesaRepository';
import { salvarAluno } from '@/data/repositories/receitaRepository';

describe('R30 — Recorrências, receitas e compromissos (B10/B11/B12/B17/B18/B28)', () => {
  it('gera ocorrências idempotentes em fevereiro/virada de ano e não recria ocorrência excluída', async () => {
    const database = criarBancoIsolado(`r30-geracao-${Date.now()}`);
    await inicializarBancoLocal(database);

    const rec = await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Aluguel',
        valorCentavos: 120000,
        diaMes: 31,
        ativa: true,
        inicioCompetencia: '2027-01',
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      undefined,
      database
    );

    // Fevereiro comum (2027-02 -> dia 28) e virada de ano (2027-12 -> 2028-01) + bissexto (2028-02 -> dia 29)
    expect(await gerarRecorrenciasMes('2027-02', database)).toBe(1);
    expect(await gerarRecorrenciasMes('2027-02', database)).toBe(0); // idempotente
    expect(await gerarRecorrenciasMes('2027-12', database)).toBe(1);
    expect(await gerarRecorrenciasMes('2028-01', database)).toBe(1);
    expect(await gerarRecorrenciasMes('2028-02', database)).toBe(1);

    const fev27 = await database.despesas.get(`${rec.id}-2027-02`);
    const fev28 = await database.despesas.get(`${rec.id}-2028-02`);
    expect(fev27?.data).toBe('2027-02-28');
    expect(fev28?.data).toBe('2028-02-29');

    // Excluir ocorrência gerada não faz ela reaparecer ao regerar o mês
    await excluirDespesa(`${rec.id}-2027-12`, database);
    expect(await gerarRecorrenciasMes('2027-12', database)).toBe(0);
    expect(await database.despesas.get(`${rec.id}-2027-12`)).toBeUndefined();

    await database.delete();
  });

  it('atualiza explicitamente apenas ocorrências previstas futuras sem tocar em pagamentos já realizados', async () => {
    const database = criarBancoIsolado(`r30-edicao-futuras-${Date.now()}`);
    await inicializarBancoLocal(database);

    const rec = await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Internet Fibra',
        valorCentavos: 10000,
        diaMes: 10,
        ativa: true,
        inicioCompetencia: '2027-01',
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      undefined,
      database
    );

    await gerarRecorrenciasMes('2027-01', database);
    await gerarRecorrenciasMes('2027-02', database);
    await gerarRecorrenciasMes('2027-03', database);

    // Confirma pagamento de janeiro (realizada)
    const despJan = await database.despesas.get(`${rec.id}-2027-01`);
    if (!despJan) throw new Error('Despesa de janeiro ausente');
    await atualizarDespesa({ ...despJan, situacao: 'realizada', data: '2027-01-10' }, database);

    const previa = await preverEdicaoOcorrenciasFuturas(rec.id, '2027-01', database);
    expect(previa.quantidade).toBe(2);
    expect(previa.competencias).toEqual(['2027-02', '2027-03']);

    // Reajusta para R$ 120,00 no dia 15 aplicando apenas às previstas >= 2027-02
    await salvarRecorrencia(
      {
        tipoRegistro: 'despesa',
        descricao: 'Internet Fibra 500Mb',
        valorCentavos: 12000,
        diaMes: 15,
        ativa: true,
        inicioCompetencia: '2027-01',
        categoriaId: 'cat-moradia',
        formaPagamento: 'pix',
      },
      rec.id,
      database,
      { atualizarPrevistasAPartirDe: '2027-02' }
    );

    const jan = await database.despesas.get(`${rec.id}-2027-01`);
    const fev = await database.despesas.get(`${rec.id}-2027-02`);
    const mar = await database.despesas.get(`${rec.id}-2027-03`);

    expect(jan?.valorCentavos).toBe(10000);
    expect(jan?.descricao).toBe('Internet Fibra');
    expect(fev?.valorCentavos).toBe(12000);
    expect(fev?.data).toBe('2027-02-15');
    expect(mar?.valorCentavos).toBe(12000);

    // Excluir regra mantém histórico intacto
    await excluirRecorrencia(rec.id, database);
    expect(await database.despesas.get(`${rec.id}-2027-01`)).toBeDefined();

    await database.delete();
  });

  it('vincula aluno em receita recorrente de personal e bloqueia crédito recorrente com mensagem clara', async () => {
    const database = criarBancoIsolado(`r30-aluno-credito-${Date.now()}`);
    await inicializarBancoLocal(database);

    const aluno = await salvarAluno('Lucas Treino', 50000, database);

    const recPersonal = await salvarRecorrencia(
      {
        tipoRegistro: 'receita',
        descricao: 'Mensalidade Lucas',
        valorCentavos: 50000,
        diaMes: 5,
        ativa: true,
        inicioCompetencia: '2027-01',
        origemReceita: 'personal',
        alunoId: aluno.id,
      },
      undefined,
      database
    );

    expect(await gerarRecorrenciasMes('2027-01', database)).toBe(1);
    const receitaGerada = await database.receitas.get(`${recPersonal.id}-2027-01`);
    expect(receitaGerada?.alunoId).toBe(aluno.id);
    expect(receitaGerada?.percentualReservaAplicado).toBe(30);

    await expect(
      salvarRecorrencia(
        {
          tipoRegistro: 'despesa',
          descricao: 'Streaming no cartão',
          valorCentavos: 4990,
          diaMes: 10,
          ativa: true,
          inicioCompetencia: '2027-01',
          categoriaId: 'cat-outros',
          formaPagamento: 'credito',
        },
        undefined,
        database
      )
    ).rejects.toThrow(/cartão de crédito não é suportada/i);

    await database.delete();
  });
});
