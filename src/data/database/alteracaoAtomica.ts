import type { ContasDatabase } from './schema';

/** Todas as mutações de domínio e a revisão de concorrência compartilham a transação.
 * Bloqueia escrita concorrente e restauração entre leitura e gravação.
 */
export async function alteracaoAtomica<T>(
  database: ContasDatabase,
  executar: () => Promise<T>
): Promise<T> {
  return database.transaction('rw', database.tables, async () => {
    const atual = await database.metadados.get('revisao_banco');
    const revisao = Number(atual?.valor ?? 0);
    if (
      !Number.isSafeInteger(revisao) ||
      revisao < 0 ||
      revisao >= Number.MAX_SAFE_INTEGER
    )
      throw new Error('Revisão local inválida.');
    const resultado = await executar();
    await database.metadados.put({
      chave: 'revisao_banco',
      valor: String(revisao + 1),
      atualizadoEm: new Date().toISOString(),
    });
    return resultado;
  });
}
