import { afterEach, describe, expect, it } from 'vitest';
import { criarBancoIsolado, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import {
  exportarBackupJson,
  obterRevisaoBanco,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';

const bancos: ContasDatabase[] = [];

function criarDb(nome: string): ContasDatabase {
  const b = criarBancoIsolado(`r11_${nome}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  bancos.push(b);
  return b;
}

function recalcularChecksumBackup(obj: Record<string, unknown>): string {
  const dadosStr = JSON.stringify(obj.dados);
  let hash = 0x811c9dc5;
  for (let i = 0; i < dadosStr.length; i++) {
    hash ^= dadosStr.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  obj.checksum = (hash >>> 0).toString(16).padStart(8, '0');
  return JSON.stringify(obj);
}

afterEach(async () => {
  while (bancos.length > 0) {
    const b = bancos.pop();
    if (b) await b.delete();
  }
});

describe('R11 — Integridade financeira e persistência (B01, B02, B14, B15)', () => {
  it('B01: rejeita registro corrompido, ID duplicado, referência inexistente e versão incompatível', async () => {
    const dbOrigem = criarDb('b01');
    await inicializarBancoLocal(dbOrigem);
    await criarDespesa(
      {
        descricao: 'Compra teste',
        valorCentavos: 5000,
        categoriaId: CATEGORIA_MERCADO_ID,
        data: '2027-01-10',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      dbOrigem
    );

    const jsonValido = await exportarBackupJson(dbOrigem);
    expect(validarBackupJson(jsonValido).valido).toBe(true);
    expect(validarBackupJson('{malformado').valido).toBe(false);

    // 1. Registro individual corrompido (valor negativo em centavos)
    const corrompido = JSON.parse(jsonValido);
    corrompido.dados.despesas[0].valorCentavos = -100;
    const resCorrompido = validarBackupJson(recalcularChecksumBackup(corrompido));
    expect(resCorrompido.valido).toBe(false);
    expect(resCorrompido.erro).toContain('despesas');

    // 2. Identificador duplicado
    const duplicado = JSON.parse(jsonValido);
    duplicado.dados.despesas.push({ ...duplicado.dados.despesas[0] });
    const resDuplicado = validarBackupJson(recalcularChecksumBackup(duplicado));
    expect(resDuplicado.valido).toBe(false);
    expect(resDuplicado.erro).toContain('Identificador duplicado');

    // 3. Referência inexistente (categoriaId inexistente)
    const refInexistente = JSON.parse(jsonValido);
    refInexistente.dados.despesas[0].categoriaId = 'cat-nao-existe';
    const resRef = validarBackupJson(recalcularChecksumBackup(refInexistente));
    expect(resRef.valido).toBe(false);
    expect(resRef.erro).toContain('Referência inexistente');

    // 4. Versão de esquema incompatível
    const versaoFutura = JSON.parse(jsonValido);
    versaoFutura.versaoEsquema = 99;
    const resVersao = validarBackupJson(JSON.stringify(versaoFutura));
    expect(resVersao.valido).toBe(false);
    expect(resVersao.erro).toContain('Versão de esquema');
  });

  it('B02 & B14: exportação atômica, rollback integral em falha, detecção de concorrência e restauração de base vazia válida', async () => {
    const dbA = criarDb('b14_a');
    const dbB = criarDb('b14_b');
    await inicializarBancoLocal(dbA);
    await inicializarBancoLocal(dbB);

    const backupVazioValido = await exportarBackupJson(dbB);

    await criarDespesa(
      {
        descricao: 'Original preservada',
        valorCentavos: 9900,
        categoriaId: CATEGORIA_MERCADO_ID,
        data: '2027-01-05',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      dbA
    );

    // Exportação concorrente durante escrita não lança erro e gera JSON íntegro
    const [jsonConcorrente] = await Promise.all([
      exportarBackupJson(dbA),
      definirOrcamentoMensal('2027-01', 'mercado', 100000, undefined, dbA),
    ]);
    expect(validarBackupJson(jsonConcorrente).valido).toBe(true);

    // Falha durante restauração executa rollback integral preservando a base anterior
    await expect(
      restaurarBackupSeguro(backupVazioValido, dbA, { injetarFalhaTeste: true })
    ).rejects.toThrow(/Falha simulada/);
    expect(await dbA.despesas.count()).toBe(1);

    // Concorrência entre confirmação e restauração (revisão alterada)
    const revisaoConfirmada = await obterRevisaoBanco(dbA);
    await definirOrcamentoMensal('2027-01', 'mercado', 120000, undefined, dbA);
    await expect(
      restaurarBackupSeguro(backupVazioValido, dbA, {
        revisaoEsperada: revisaoConfirmada,
      })
    ).rejects.toThrow(/base foi modificada/i);
    expect(await dbA.despesas.count()).toBe(1);

    // Restauração de base vazia válida com revisão atualizada funciona e devolve backup preventivo
    const revisaoAtual = await obterRevisaoBanco(dbA);
    const { backupPreventivoJson } = await restaurarBackupSeguro(
      backupVazioValido,
      dbA,
      { revisaoEsperada: revisaoAtual }
    );
    expect(await dbA.despesas.count()).toBe(0);
    expect(validarBackupJson(backupPreventivoJson).totais?.despesas).toBe(1);
  });

  it('B15: impede duplicidade de orçamento em operações concorrentes', async () => {
    const dbConc = criarDb('b15');
    await inicializarBancoLocal(dbConc);

    await Promise.all([
      definirOrcamentoMensal('2027-01', 'mercado', 100000, undefined, dbConc),
      definirOrcamentoMensal('2027-01', 'mercado', 120000, undefined, dbConc),
      definirOrcamentoMensal('2027-01', 'mercado', 130000, undefined, dbConc),
    ]);

    const orcamentos = await dbConc.orcamentos.toArray();
    expect(orcamentos).toHaveLength(1);
    expect(orcamentos[0]?.chaveUnica).toBe('2027-01|mercado|');
  });

  it('exporta e restaura 10.000 registros sem perda ou corrupção', async () => {
    const dbOrigem = criarDb('vol10k_orig');
    const dbDestino = criarDb('vol10k_dest');
    await inicializarBancoLocal(dbOrigem);
    await inicializarBancoLocal(dbDestino);

    const agora = new Date().toISOString();
    const lote = Array.from({ length: 10000 }, (_, i) => ({
      id: `d10k-${i}`,
      descricao: `Lançamento ${i}`,
      valorCentavos: 100 + (i % 5000),
      categoriaId: CATEGORIA_MERCADO_ID,
      data: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`,
      competencia: '2027-01',
      formaPagamento: 'pix' as const,
      tipo: 'variavel' as const,
      situacao: 'realizada' as const,
      criadoEm: agora,
      atualizadoEm: agora,
    }));
    await dbOrigem.despesas.bulkAdd(lote);

    const json = await exportarBackupJson(dbOrigem);
    await restaurarBackupSeguro(json, dbDestino);
    expect(await dbDestino.despesas.count()).toBe(10000);
  }, 30000);
});
