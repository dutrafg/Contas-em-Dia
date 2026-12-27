import { afterEach, describe, expect, it } from 'vitest';
import { criarBancoIsolado, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  atualizarTema,
  obterConfiguracao,
} from '@/data/repositories/configuracaoRepository';

const bancosParaLimpar: ContasDatabase[] = [];

afterEach(async () => {
  while (bancosParaLimpar.length > 0) {
    const banco = bancosParaLimpar.pop();
    if (banco) {
      await banco.delete();
    }
  }
});

describe('Persistência IndexedDB (Dexie) e seed da Edição 2027', () => {
  it('inicializa categorias da Seção 13 sem categorias automotivas e com regras de 2027', async () => {
    const banco = criarBancoIsolado(`seed_${Date.now()}`);
    bancosParaLimpar.push(banco);

    const resultado = await inicializarBancoLocal(banco);
    expect(resultado.totalCategorias).toBe(10);
    expect(resultado.configuracao.dataInicioAcompanhamento).toBe('2027-01-01');
    expect(resultado.configuracao.percentualReservaSalario).toBe(10);
    expect(resultado.configuracao.percentualReservaPersonal).toBe(30);
    expect(resultado.configuracao.instituicaoCdbPadrao).toBe('Banco Inter');

    const categorias = await banco.categorias.toArray();
    const nomes = categorias.map((c) => c.nome.toLowerCase());
    expect(nomes).toContain('mercado');
    expect(nomes).toContain('profissional');
    expect(nomes.some((n) => /ve[íi]culo|combust[íi]vel|moto|ipva/.test(n))).toBe(false);

    // Base de produção deve iniciar zerada em registros financeiros
    expect(await banco.receitas.count()).toBe(0);
    expect(await banco.despesas.count()).toBe(0);
    expect(await banco.investimentos.count()).toBe(0);
  });

  it('preserva dados existentes em reinicializações e persiste troca de tema', async () => {
    const banco = criarBancoIsolado(`idempotencia_${Date.now()}`);
    bancosParaLimpar.push(banco);

    await inicializarBancoLocal(banco);
    await atualizarTema('dark', banco);

    // Reexecutar inicialização não pode sobrescrever preferências nem duplicar categorias
    const segundaExecucao = await inicializarBancoLocal(banco);
    expect(segundaExecucao.totalCategorias).toBe(10);
    expect(segundaExecucao.configuracao.tema).toBe('dark');

    const lida = await obterConfiguracao(banco);
    expect(lida?.tema).toBe('dark');
  });
});
