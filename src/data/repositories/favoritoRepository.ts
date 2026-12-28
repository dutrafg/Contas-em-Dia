import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { type ContasDatabase, db } from '@/data/database/schema';
import type {
  Centavos,
  FavoritoLancamento,
  FormaPagamento,
  OrigemReceita,
} from '@/domain/types/finance';
import { favoritoLancamentoSchema } from '@/domain/validation/schemas';
import { notificarAlteracaoDados } from '@/services/crossTabSync';

function gerarIdFavorito(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fav-${crypto.randomUUID()}`;
  }
  return `fav-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface NovoFavoritoInput {
  tipo: 'despesa' | 'receita';
  descricao: string;
  categoriaId?: string;
  valorSugeridoCentavos?: Centavos;
  formaPagamento?: FormaPagamento;
  estabelecimento?: string;
  origemReceita?: OrigemReceita;
}

export async function criarFavorito(
  entrada: NovoFavoritoInput,
  database: ContasDatabase = db
): Promise<FavoritoLancamento> {
  const salvo = await alteracaoAtomica(database, async () => {
    const totalAtual = await database.favoritos.count();
    const registro = favoritoLancamentoSchema.parse({
      id: gerarIdFavorito(),
      tipo: entrada.tipo,
      descricao: entrada.descricao.trim(),
      categoriaId: entrada.categoriaId,
      valorSugeridoCentavos: entrada.valorSugeridoCentavos,
      formaPagamento: entrada.formaPagamento,
      estabelecimento: entrada.estabelecimento?.trim() || undefined,
      origemReceita: entrada.origemReceita,
      ordem: totalAtual + 1,
      criadoEm: new Date().toISOString(),
    });
    await database.favoritos.add(registro);
    return registro;
  });

  if (database === db) notificarAlteracaoDados();
  return salvo;
}

export async function excluirFavorito(
  id: string,
  database: ContasDatabase = db
): Promise<void> {
  await alteracaoAtomica(database, async () => {
    await database.favoritos.delete(id);
  });
  if (database === db) notificarAlteracaoDados();
}
