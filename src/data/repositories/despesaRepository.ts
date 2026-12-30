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
import {
  DATA_INICIO_EDICAO_2027,
  obterCompetencia,
  validarDataDentroDaEdicao,
} from '@/domain/finance/date';
import { MAX_CENTAVOS_SEGUROS } from '@/domain/finance/money';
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
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { categoriaSchema, orcamentoSchema } from '@/domain/validation/schemas';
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
  if (
    entrada.valorCentavos <= 0 ||
    !Number.isSafeInteger(entrada.valorCentavos) ||
    entrada.valorCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError(
      'Valor da despesa deve ser positivo em centavos inteiros dentro do limite seguro.'
    );
  }
  if (!entrada.descricao.trim()) {
    throw new RangeError('Descrição da despesa é obrigatória.');
  }

  if (
    entrada.formaPagamento === 'credito' &&
    entrada.situacao === 'realizada' &&
    !entrada.compraCartaoId
  )
    throw new Error('Selecione um cartão para registrar compra realizada no crédito.');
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
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      despesa.data,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    if (!(await database.categorias.get(despesa.categoriaId)))
      throw new Error('Categoria inexistente.');
    if (despesa.cartaoId && !(await database.cartoes.get(despesa.cartaoId)))
      throw new Error('Cartão inexistente.');
    await database.despesas.add(despesa);
  });
  if (database === db) notificarAlteracaoDados();
  return despesa;
}

export async function atualizarDespesa(
  despesa: Despesa,
  database: ContasDatabase = db,
  quantidadeParcelas = 1
): Promise<Despesa> {
  const original = await database.despesas.get(despesa.id);
  if (original?.compraCartaoId) {
    if (original.atualizadoEm !== despesa.atualizadoEm) {
      throw new Error('Despesa vinculada modificada em outra aba. Atualize a lista.');
    }
    if (
      despesa.data !== original.data ||
      despesa.formaPagamento !== 'credito' ||
      despesa.situacao !== 'realizada'
    ) {
      throw new Error(
        'Compra vinculada: data, forma e situação não podem ser alteradas isoladamente. Utilize o fluxo de estorno ou nova compra no cartão.'
      );
    }
    // A05: Só altera o valor original da compra se o usuário realmente alterou o valor;
    // alterações não financeiras (descrição, categoria, estabelecimento) preservam o valor de origem mesmo com estorno parcial.
    const alterouValor = despesa.valorCentavos !== original.valorCentavos;
    await editarCompraCartao(
      original.compraCartaoId,
      {
        descricao: despesa.descricao.replace(/ \(\d+x\)$/, ''),
        ...(alterouValor ? { valorTotalCentavos: despesa.valorCentavos } : {}),
        categoriaId: despesa.categoriaId,
        estabelecimento: despesa.estabelecimento,
      },
      database
    );
    return (await database.despesas.get(despesa.id))!;
  }
  // A previsão é convertida para uma compra vinculada sem duplicar a despesa.
  if (
    original?.situacao === 'prevista' &&
    original.formaPagamento === 'credito' &&
    despesa.formaPagamento === 'credito' &&
    despesa.situacao === 'realizada'
  ) {
    if (!despesa.cartaoId)
      throw new Error('Selecione um cartão em Registros antes de confirmar.');
    await registrarCompraCartao(
      {
        cartaoId: despesa.cartaoId,
        descricao: despesa.descricao,
        valorTotalCentavos: despesa.valorCentavos,
        quantidadeParcelas,
        dataCompra: despesa.data,
        categoriaId: despesa.categoriaId,
        subcategoria: despesa.subcategoria,
        estabelecimento: despesa.estabelecimento,
        observacoes: despesa.observacoes,
        previsao: { id: despesa.id, atualizadoEm: despesa.atualizadoEm },
      },
      database
    );
    return (await database.despesas.get(despesa.id))!;
  }
  if (
    (despesa.formaPagamento === 'credito' && despesa.situacao === 'realizada') ||
    despesa.compraCartaoId
  )
    throw new Error('Registre a compra pelo cartão.');
  const atualizada: Despesa = {
    ...despesa,
    cartaoId: despesa.formaPagamento === 'credito' ? despesa.cartaoId : undefined,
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
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      atualizada.data,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    if (
      !Number.isSafeInteger(atualizada.valorCentavos) ||
      atualizada.valorCentavos <= 0 ||
      atualizada.valorCentavos > MAX_CENTAVOS_SEGUROS ||
      !(await database.categorias.get(atualizada.categoriaId))
    )
      throw new Error('Despesa inválida.');
    if (atualizada.cartaoId && !(await database.cartoes.get(atualizada.cartaoId)))
      throw new Error('Cartão inexistente.');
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
  if (escopo === 'categoria' && referenciaId === CATEGORIA_MERCADO_ID) {
    escopo = 'mercado';
    referenciaId = undefined;
  }
  if (
    !Number.isSafeInteger(limiteCentavos) ||
    limiteCentavos < 0 ||
    limiteCentavos > MAX_CENTAVOS_SEGUROS
  )
    throw new Error('Limite inválido.');
  const agoraIso = new Date().toISOString();
  const chaveUnica = gerarChaveUnicaOrcamento(competencia, escopo, referenciaId);

  const orcamento = await alteracaoAtomica(database, async () => {
    const existente = await database.orcamentos
      .where('chaveUnica')
      .equals(chaveUnica)
      .first();

    if (
      escopo === 'categoria' &&
      (!referenciaId || !(await database.categorias.get(referenciaId)))
    )
      throw new Error('Categoria inválida.');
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

    await database.orcamentos.put(orcamentoSchema.parse(registro));
    return registro;
  });

  if (database === db) notificarAlteracaoDados();
  return orcamento;
}
