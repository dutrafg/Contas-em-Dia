import { describe, expect, it } from 'vitest';
import { ContasDatabase, VERSAO_ESQUEMA_ATUAL } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarFavorito, excluirFavorito } from '@/data/repositories/favoritoRepository';
import { exportarBackupJson, restaurarBackupSeguro } from '@/services/backupService';

function fnv1aHex(texto: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

describe('R46 — Favoritos locais, migração Dexie v3 e compatibilidade de backup', () => {
  it('cria, lista, exporta, restaura e exclui favoritos sem quebrar backups R35 sem o campo favoritos', async () => {
    expect(VERSAO_ESQUEMA_ATUAL).toBe(3);

    const testDb = new ContasDatabase(`ced_test_r46_${Date.now()}`);
    await inicializarBancoLocal(testDb);
    try {
      const fav = await criarFavorito(
        {
          tipo: 'despesa',
          descricao: 'Padaria da esquina',
          categoriaId: 'cat-alimentacao',
          valorSugeridoCentavos: 2450,
          formaPagamento: 'pix',
          estabelecimento: 'Padaria Central',
        },
        testDb
      );

      expect(fav.id).toMatch(/^fav-/);
      expect(await testDb.favoritos.count()).toBe(1);

      // Exporta com favoritos e restaura
      const jsonR46 = await exportarBackupJson(testDb);
      await excluirFavorito(fav.id, testDb);
      expect(await testDb.favoritos.count()).toBe(0);

      await restaurarBackupSeguro(jsonR46, testDb);
      expect(await testDb.favoritos.count()).toBe(1);

      // Simula backup R35 válido (sem a chave "favoritos") -> deve restaurar sem erro
      const parsed = JSON.parse(jsonR46) as {
        checksum: string;
        dados: Record<string, unknown>;
      };
      delete parsed.dados['favoritos'];
      parsed.checksum = fnv1aHex(JSON.stringify(parsed.dados));
      await restaurarBackupSeguro(JSON.stringify(parsed), testDb);
      expect(await testDb.favoritos.count()).toBe(0);
    } finally {
      await testDb.delete();
    }
  });
});
