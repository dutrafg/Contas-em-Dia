import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import {
  editarCompraCartao,
  excluirCompraCartao,
  registrarCompraCartao,
} from './cartaoRepository';
import {
  db,
  gerarChaveUnicaOrcamento,
  type ContasDatabase,
} from '@/data/database/schema';
import { obterCompetencia } from '@/domain/finance/date';
import type {
  Categoria,
  Centavos,
  CompetenciaMensal,
  DataISO,
  Despesa,
  FormaPagamento,
  Orcamento,
  SituacaoDespesa,
  TipoDespesa,
} from '@/domain/types/finance';
import { categoriaSchema } from '@/domain/validation/schemas';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

interface NovaDespesaInput {
  descricao: string;
  valorCentavos: Centavos;
  categoriaId: string;
  subcategoria?: string;
  data: DataISO;
  formaPagamento: FormaPagamento;
  estabelecimento?: string;
  cartaoId?: string;
  compraCartaoId?: string;
  tipo: TipoDespesa;
  situacao: SituacaoDespesa;
  observacoes?: string;
}

export async function criarDespesa(
  entrada: NovaDespesaInput,
  database: ContasDatabase = db
): Promise<Despesa> {
  if (entrada.valorCentavos <= 0 || !Number.isSafeInteger(entrada.valorCentavos)) {
    throw new RangeError('Valor da despesa deve ser positivo em centavos inteiros.');
  }

  if (entrada.formaPagamento === 'credito' && !entrada.compraCartaoId)
    throw new Error('Selecione um cartão para registrar compra no crédito.');
  const agoraIso = new Date().toISOString();
  const despesa: Despesa = {
    id: gerarId('desp'),
    descricao: entrada.descricao.trim(),
    valorCentavos: entrada.valorCentavos,
    categoriaId: entrada.categoriaId,
    subcategoria: entrada.subcategoria?.trim() || undefined,
    data: entrada.data,
    competencia: obterCompetencia(entrada.data),
    formaPagamento: entrada.formaPagamento,
    estabelecimento: entrada.estabelecimento?.trim() || undefined,
    cartaoId: entrada.cartaoId,
    compraCartaoId: entrada.compraCartaoId,
    tipo: entrada.tipo,
    situacao: entrada.situacao,
    observacoes: entrada.observacoes?.trim() || undefined,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };

  await alteracaoAtomica(database, async () => {
    if (!(await database.categorias.get(despesa.categoriaId)))
      throw new Error('Categoria inexistente.');
    await database.despesas.add(despesa);
  });
  if (database === db) notificarAlteracaoDados();
  return despesa;
}

export async function atualizarDespesa(
  despesa: Despesa,
  database: ContasDatabase = db
): Promise<Despesa> {
  const original = await database.despesas.get(despesa.id);
  if (original?.compraCartaoId) {
    if (
      despesa.data !== original.data ||
      despesa.formaPagamento !== 'credito' ||
      despesa.situacao !== 'realizada'
    )
      throw new Error(
        'Compra vinculada: data, forma e situação não podem ser alteradas isoladamente.'
      );
    await editarCompraCartao(
      original.compraCartaoId,
      {
        descricao: despesa.descricao.replace(/ \(\d+x\)$/, ''),
        valorTotalCentavos: despesa.valorCentavos,
        categoriaId: despesa.categoriaId,
        estabelecimento: despesa.estabelecimento,
      },
      database
    );
    return (await database.despesas.get(despesa.id))!;
  }
  if (despesa.formaPagamento === 'credito' || despesa.compraCartaoId)
    throw new Error('Registre a compra pelo cartão.');
  const atualizada: Despesa = {
    ...despesa,
    competencia: obterCompetencia(despesa.data),
    atualizadoEm: new Date().toISOString(),
  };
  await alteracaoAtomica(database, async () => {
    const existente = await database.despesas.get(despesa.id);
    if (
      !existente ||
      existente.atualizadoEm !== despesa.atualizadoEm ||
      existente.compraCartaoId
    )
      throw new Error('Despesa modificada em outra aba. Atualize a lista.');
    if (
      !Number.isSafeInteger(atualizada.valorCentavos) ||
      atualizada.valorCentavos <= 0 ||
      !(await database.categorias.get(atualizada.categoriaId))
    )
      throw new Error('Despesa inválida.');
    await database.despesas.put(atualizada);
  });
  if (database === db) notificarAlteracaoDados();
  return atualizada;
}

export async function excluirDespesa(
  despesaId: string,
  database: ContasDatabase = db
): Promise<Despesa | undefined> {
  const existente = await database.despesas.get(despesaId);
  if (!existente) return undefined;
  if (existente.compraCartaoId) {
    await excluirCompraCartao(existente.compraCartaoId, database);
    return undefined;
  }
  await alteracaoAtomica(database, async () => {
    const atual = await database.despesas.get(despesaId);
    if (!atual || atual.atualizadoEm !== existente.atualizadoEm || atual.compraCartaoId)
      throw new Error('Despesa modificada em outra aba.');
    await database.despesas.delete(despesaId);
  });
  if (database === db) notificarAlteracaoDados();
  return existente;
}

export async function restaurarDespesaExcluida(
  despesa: Despesa,
  database: ContasDatabase = db
): Promise<void> {
  if (despesa.compraCartaoId)
    throw new Error('Não é possível restaurar isoladamente uma compra de cartão.');
  await alteracaoAtomica(database, () => database.despesas.put(despesa));
  if (database === db) notificarAlteracaoDados();
}

export async function duplicarDespesa(
  despesaId: string,
  database: ContasDatabase = db
): Promise<Despesa> {
  const original = await database.despesas.get(despesaId);
  if (!original) throw new Error('Despesa não encontrada para duplicação.');
  if (original.compraCartaoId) {
    const compra = await database.comprasCartao.get(original.compraCartaoId);
    if (!compra || compra.estornada) throw new Error('Compra original indisponível.');
    const { compra: nova } = await registrarCompraCartao(
      { ...compra, descricao: compra.descricao + ' (cópia)' },
      database
    );
    return (await database.despesas.filter((d) => d.compraCartaoId === nova.id).first())!;
  }
  return criarDespesa(
    {
      descricao: `${original.descricao} (cópia)`,
      valorCentavos: original.valorCentavos,
      categoriaId: original.categoriaId,
      subcategoria: original.subcategoria,
      data: original.data,
      formaPagamento: original.formaPagamento,
      estabelecimento: original.estabelecimento,
      tipo: original.tipo,
      situacao: original.situacao,
      observacoes: original.observacoes,
    },
    database
  );
}

export async function criarCategoria(
  nome: string,
  cor: string,
  subcategorias: string[] = [],
  database: ContasDatabase = db
): Promise<Categoria> {
  const agoraIso = new Date().toISOString();
  const total = await database.categorias.count();
  const categoria = categoriaSchema.parse({
    id: gerarId('cat'),
    nome: nome.trim(),
    subcategorias: subcategorias.map((s) => s.trim()).filter(Boolean),
    icone: 'tag',
    cor,
    ordem: total + 1,
    arquivada: false,
    padrao: false,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  });

  await alteracaoAtomica(database, () => database.categorias.add(categoria));
  if (database === db) notificarAlteracaoDados();
  return categoria;
}

/**
 * Arquiva uma categoria preservando integralmente o histórico financeiro vinculado.
 */
export async function alternarArquivoCategoria(
  categoriaId: string,
  database: ContasDatabase = db
): Promise<Categoria> {
  const atual = await database.categorias.get(categoriaId);
  if (!atual) throw new Error('Categoria não encontrada.');
  const atualizada: Categoria = {
    ...atual,
    arquivada: !atual.arquivada,
    atualizadoEm: new Date().toISOString(),
  };
  await alteracaoAtomica(database, () => database.categorias.put(atualizada));
  if (database === db) notificarAlteracaoDados();
  return atualizada;
}

export async function definirOrcamentoMensal(
  competencia: CompetenciaMensal,
  escopo: Orcamento['escopo'],
  limiteCentavos: Centavos,
  referenciaId?: string,
  database: ContasDatabase = db
): Promise<Orcamento> {
  const agoraIso = new Date().toISOString();
  const chaveUnica = gerarChaveUnicaOrcamento(competencia, escopo, referenciaId);

  const orcamento = await alteracaoAtomica(database, async () => {
    const existente = await database.orcamentos
      .where('chaveUnica')
      .equals(chaveUnica)
      .first();

    const registro: Orcamento = {
      id: existente?.id ?? `orc-${competencia}-${escopo}-${referenciaId ?? 'global'}`,
      chaveUnica,
      competencia,
      escopo,
      referenciaId,
      limiteCentavos: Math.max(0, limiteCentavos),
      criadoEm: existente?.criadoEm ?? agoraIso,
      atualizadoEm: agoraIso,
    };

    await database.orcamentos.put(registro);
    return registro;
  });

  if (database === db) notificarAlteracaoDados();
  return orcamento;
}
