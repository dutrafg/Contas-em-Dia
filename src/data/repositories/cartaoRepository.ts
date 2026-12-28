import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import {
  calcularDatasFatura,
  gerarPlanoParcelas,
  recalcularEstadoFatura,
  valorLiquidoParcela,
} from '@/domain/finance/cartoes';
import {
  DATA_INICIO_EDICAO_2027,
  deslocarCompetencia,
  obterCompetencia,
  validarDataDentroDaEdicao,
} from '@/domain/finance/date';
import { MAX_CENTAVOS_SEGUROS, MAX_PARCELAS_CARTAO } from '@/domain/finance/money';
import type {
  Cartao,
  EventoCompraCartao,
  Centavos,
  CompraCartao,
  CompetenciaMensal,
  DataISO,
  Despesa,
  Fatura,
  FormaPagamento,
  PagamentoFatura,
  ParcelaCartao,
} from '@/domain/types/finance';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

interface NovoCartaoInput {
  nome: string;
  instituicao: string;
  limiteBancarioCentavos: Centavos;
  limitePessoalCentavos: Centavos;
  diaFechamento: number;
  diaVencimento: number;
  cor: string;
}

/** Recalcula integralmente valorPago, creditoExcedente e situacao das faturas afetadas dentro de uma transação ativa. */
async function sincronizarFaturasAfetadas(
  database: ContasDatabase,
  faturaIds: Iterable<string>,
  agoraIso: string,
  dataReferencia?: DataISO
): Promise<void> {
  const unicos = Array.from(new Set(faturaIds));
  for (const faturaId of unicos) {
    const fatura = await database.faturas.get(faturaId);
    if (!fatura) continue;

    const parcelas = await database.parcelasCartao
      .where('faturaId')
      .equals(faturaId)
      .toArray();
    const totalParcelas = parcelas.reduce((acc, p) => acc + valorLiquidoParcela(p), 0);

    const pagamentos = await database.pagamentosFatura
      .where('faturaId')
      .equals(faturaId)
      .toArray();
    const totalPago = pagamentos.reduce((acc, pg) => acc + pg.valorCentavos, 0);

    const { situacao, creditoExcedenteCentavos } = recalcularEstadoFatura(
      totalParcelas,
      totalPago,
      dataReferencia
        ? {
            dataFechamento: fatura.dataFechamento,
            dataVencimento: fatura.dataVencimento,
            dataReferencia,
          }
        : undefined
    );

    await database.faturas.put({
      ...fatura,
      valorPagoCentavos: totalPago,
      creditoExcedenteCentavos,
      situacao,
      atualizadoEm: agoraIso,
    });
  }
}

async function obterOuCriarFaturaAberta(
  database: ContasDatabase,
  cartao: Cartao,
  competenciaDesejada: CompetenciaMensal,
  agoraIso: string
): Promise<Fatura> {
  let comp = competenciaDesejada;
  // B09: nunca reabrir silenciosamente uma fatura já paga; rola para a próxima competência aberta
  for (let tentativas = 0; tentativas < 24; tentativas++) {
    const existente = await database.faturas
      .where('[cartaoId+competencia]')
      .equals([cartao.id, comp])
      .first();

    if (!existente) {
      const { dataFechamento, dataVencimento } = calcularDatasFatura(
        comp,
        cartao.diaFechamento,
        cartao.diaVencimento
      );
      const nova: Fatura = {
        id: gerarId('fat'),
        cartaoId: cartao.id,
        competencia: comp,
        dataFechamento,
        dataVencimento,
        situacao: 'aberta',
        valorPagoCentavos: 0,
        creditoExcedenteCentavos: 0,
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      };
      await database.faturas.add(nova);
      return nova;
    }

    if (existente.situacao !== 'paga') {
      return existente;
    }

    comp = deslocarCompetencia(comp, 1);
  }

  throw new Error('Não foi possível localizar competência aberta para a fatura.');
}

export async function criarCartao(
  entrada: NovoCartaoInput,
  database: ContasDatabase = db
): Promise<Cartao> {
  const agoraIso = new Date().toISOString();
  // B06: permite dias configurados de 1 a 31 preservando a configuração original
  const cartao: Cartao = {
    id: gerarId('card'),
    nome: entrada.nome.trim(),
    instituicao: entrada.instituicao.trim(),
    limiteBancarioCentavos: Math.max(0, entrada.limiteBancarioCentavos),
    limitePessoalCentavos: Math.max(0, entrada.limitePessoalCentavos),
    diaFechamento: Math.max(1, Math.min(31, Math.trunc(entrada.diaFechamento))),
    diaVencimento: Math.max(1, Math.min(31, Math.trunc(entrada.diaVencimento))),
    cor: entrada.cor,
    arquivado: false,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };
  await alteracaoAtomica(database, () => database.cartoes.add(cartao));
  if (database === db) notificarAlteracaoDados();
  return cartao;
}

interface NovaCompraCartaoInput {
  cartaoId: string;
  descricao: string;
  valorTotalCentavos: Centavos;
  quantidadeParcelas: number;
  dataCompra: DataISO;
  categoriaId: string;
  subcategoria?: string;
  estabelecimento?: string;
  observacoes?: string;
  /** Previsão a converter sem criar um segundo lançamento. */
  previsao?: { id: string; atualizadoEm: string };
}

/** Registra compra e converte eventual previsão na mesma transação. */
export async function registrarCompraCartao(
  entrada: NovaCompraCartaoInput,
  database: ContasDatabase = db
): Promise<{ compra: CompraCartao; parcelas: ParcelaCartao[] }> {
  const agoraIso = new Date().toISOString();

  if (
    !Number.isSafeInteger(entrada.valorTotalCentavos) ||
    entrada.valorTotalCentavos <= 0 ||
    entrada.valorTotalCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError('Valor total da compra inválido.');
  }
  if (
    !Number.isInteger(entrada.quantidadeParcelas) ||
    entrada.quantidadeParcelas < 1 ||
    entrada.quantidadeParcelas > MAX_PARCELAS_CARTAO
  ) {
    throw new RangeError(
      `Quantidade de parcelas deve estar entre 1 e ${MAX_PARCELAS_CARTAO}.`
    );
  }
  if (!entrada.descricao.trim()) {
    throw new RangeError('Descrição da compra é obrigatória.');
  }

  const resultado = await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.dataCompra,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    const cartao = await database.cartoes.get(entrada.cartaoId);
    if (!cartao) throw new Error('Cartão não encontrado.');
    if (!(await database.categorias.get(entrada.categoriaId))) {
      throw new Error('Categoria inexistente.');
    }

    const previsao = entrada.previsao
      ? await database.despesas.get(entrada.previsao.id)
      : undefined;
    if (
      entrada.previsao &&
      (!previsao ||
        previsao.situacao !== 'prevista' ||
        previsao.compraCartaoId ||
        previsao.formaPagamento !== 'credito' ||
        previsao.atualizadoEm !== entrada.previsao.atualizadoEm)
    ) {
      throw new Error('Previsão alterada ou já confirmada. Atualize a lista.');
    }
    if (entrada.previsao && cartao.arquivado) {
      throw new Error('Selecione um cartão ativo.');
    }

    const compra: CompraCartao = {
      id: gerarId('cc'),
      cartaoId: cartao.id,
      descricao: entrada.descricao.trim(),
      valorTotalCentavos: entrada.valorTotalCentavos,
      quantidadeParcelas: entrada.quantidadeParcelas,
      dataCompra: entrada.dataCompra,
      categoriaId: entrada.categoriaId,
      subcategoria: entrada.subcategoria?.trim() || undefined,
      estabelecimento: entrada.estabelecimento?.trim() || undefined,
      estornada: false,
      valorEstornadoCentavos: 0,
      observacoes: entrada.observacoes?.trim() || undefined,
      criadoEm: agoraIso,
      atualizadoEm: agoraIso,
    };
    await database.comprasCartao.add(compra);

    const plano = gerarPlanoParcelas(
      entrada.valorTotalCentavos,
      entrada.quantidadeParcelas,
      entrada.dataCompra,
      cartao.diaFechamento
    );

    const parcelasCriadas: ParcelaCartao[] = [];
    const faturasAfetadas: string[] = [];

    let ultimaCompetencia: string | undefined;
    for (const item of plano) {
      const destino =
        ultimaCompetencia && item.competencia <= ultimaCompetencia
          ? deslocarCompetencia(ultimaCompetencia, 1)
          : item.competencia;
      const fatura = await obterOuCriarFaturaAberta(database, cartao, destino, agoraIso);
      ultimaCompetencia = fatura.competencia;
      faturasAfetadas.push(fatura.id);

      parcelasCriadas.push({
        id: gerarId('parc'),
        compraCartaoId: compra.id,
        cartaoId: cartao.id,
        faturaId: fatura.id,
        numeroParcela: item.numeroParcela,
        totalParcelas: item.totalParcelas,
        valorCentavos: item.valorCentavos,
        valorEstornadoCentavos: 0,
        competencia: fatura.competencia,
        antecipada: false,
        estornada: false,
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      });
    }

    await database.parcelasCartao.bulkAdd(parcelasCriadas);
    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);

    const despesaVinculada: Despesa = {
      id: previsao?.id ?? gerarId('desp'),
      descricao:
        entrada.quantidadeParcelas > 1
          ? `${entrada.descricao.trim()} (${entrada.quantidadeParcelas}x)`
          : entrada.descricao.trim(),
      valorCentavos: entrada.valorTotalCentavos,
      categoriaId: entrada.categoriaId,
      subcategoria: entrada.subcategoria?.trim() || undefined,
      data: entrada.dataCompra,
      competencia: obterCompetencia(entrada.dataCompra),
      formaPagamento: 'credito',
      estabelecimento: entrada.estabelecimento?.trim() || undefined,
      cartaoId: cartao.id,
      compraCartaoId: compra.id,
      tipo: previsao?.tipo ?? 'variavel',
      situacao: 'realizada',
      observacoes: entrada.observacoes?.trim() || undefined,
      criadoEm: previsao?.criadoEm ?? agoraIso,
      atualizadoEm: agoraIso,
    };
    if (previsao) await database.despesas.put(despesaVinculada);
    else await database.despesas.add(despesaVinculada);

    return { compra, parcelas: parcelasCriadas };
  });

  if (database === db) notificarAlteracaoDados();
  return resultado;
}

/**
 * B09: Edita uma compra de cartão recalculando parcelas e todas as faturas afetadas.
 */
export async function editarCompraCartao(
  compraId: string,
  alteracoes: {
    descricao?: string;
    valorTotalCentavos?: Centavos;
    categoriaId?: string;
    estabelecimento?: string;
  },
  database: ContasDatabase = db
): Promise<CompraCartao> {
  const agoraIso = new Date().toISOString();

  const atualizada = await alteracaoAtomica(database, async () => {
    const compra = await database.comprasCartao.get(compraId);
    if (!compra) throw new Error('Compra não encontrada.');
    const cartao = await database.cartoes.get(compra.cartaoId);
    if (!cartao) throw new Error('Cartão não encontrado.');

    const novoValor = alteracoes.valorTotalCentavos ?? compra.valorTotalCentavos;
    const novaDesc = alteracoes.descricao?.trim() || compra.descricao;
    if (!Number.isSafeInteger(novoValor) || novoValor <= 0)
      throw new RangeError('Valor inválido.');
    if (
      novoValor !== compra.valorTotalCentavos &&
      (compra.valorEstornadoCentavos ?? 0) > 0
    )
      throw new Error('Compra com estorno: o valor original deve ser preservado.');
    if (novoValor !== compra.valorTotalCentavos) {
      const parcelas = await database.parcelasCartao
        .where('compraCartaoId')
        .equals(compraId)
        .toArray();
      for (const parcela of parcelas) {
        if (
          await database.pagamentosFatura
            .where('faturaId')
            .equals(parcela.faturaId)
            .count()
        )
          throw new Error(
            'Compra com pagamento registrado: utilize estorno, sem alterar a fatura paga.'
          );
      }
    }

    const eventoEdicao: EventoCompraCartao = {
      id: gerarId('evcc'),
      tipo: novoValor !== compra.valorTotalCentavos ? 'edicao_valor' : 'edicao_metadados',
      data: compra.dataCompra,
      valorCentavos: novoValor !== compra.valorTotalCentavos ? novoValor : undefined,
      valorAnteriorCentavos:
        novoValor !== compra.valorTotalCentavos ? compra.valorTotalCentavos : undefined,
      observacao:
        novoValor !== compra.valorTotalCentavos
          ? 'Alteração de valor total da compra'
          : 'Alteração de descrição/categoria/estabelecimento',
      registradoEm: agoraIso,
    };

    const novaCompra: CompraCartao = {
      ...compra,
      descricao: novaDesc,
      categoriaId: alteracoes.categoriaId ?? compra.categoriaId,
      estabelecimento: alteracoes.estabelecimento ?? compra.estabelecimento,
      valorTotalCentavos: novoValor,
      historicoEventos: [...(compra.historicoEventos ?? []), eventoEdicao],
      atualizadoEm: agoraIso,
    };
    await database.comprasCartao.put(novaCompra);

    const parcelasAntigas = await database.parcelasCartao
      .where('compraCartaoId')
      .equals(compraId)
      .sortBy('numeroParcela');
    const faturasAfetadas = parcelasAntigas.map((p) => p.faturaId);

    const novoPlano = gerarPlanoParcelas(
      novoValor,
      compra.quantidadeParcelas,
      compra.dataCompra,
      cartao.diaFechamento
    );

    for (let i = 0; i < parcelasAntigas.length; i++) {
      const parc = parcelasAntigas[i];
      const plan = novoPlano[i];
      if (parc && plan) {
        await database.parcelasCartao.put({
          ...parc,
          valorCentavos: plan.valorCentavos,
          atualizadoEm: agoraIso,
        });
      }
    }

    const despesa = await database.despesas
      .filter((d) => d.compraCartaoId === compraId)
      .first();
    if (despesa) {
      await database.despesas.put({
        ...despesa,
        descricao:
          compra.quantidadeParcelas > 1
            ? `${novaDesc} (${compra.quantidadeParcelas}x)`
            : novaDesc,
        valorCentavos: novoValor - (compra.valorEstornadoCentavos ?? 0),
        categoriaId: novaCompra.categoriaId,
        estabelecimento: novaCompra.estabelecimento,
        atualizadoEm: agoraIso,
      });
    }

    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);
    return novaCompra;
  });

  if (database === db) notificarAlteracaoDados();
  return atualizada;
}

/** B09: Exclui compra de cartão e recalcula todas as faturas afetadas atomicamente. */
export async function excluirCompraCartao(
  compraId: string,
  database: ContasDatabase = db
): Promise<void> {
  const agoraIso = new Date().toISOString();
  await alteracaoAtomica(database, async () => {
    const parcelas = await database.parcelasCartao
      .where('compraCartaoId')
      .equals(compraId)
      .toArray();
    const faturasAfetadas = parcelas.map((p) => p.faturaId);
    for (const faturaId of faturasAfetadas) {
      if (await database.pagamentosFatura.where('faturaId').equals(faturaId).count())
        throw new Error(
          'Compra com pagamento registrado: utilize estorno para preservar o histórico.'
        );
    }

    await database.parcelasCartao.where('compraCartaoId').equals(compraId).delete();
    await database.comprasCartao.delete(compraId);
    await database.despesas.filter((d) => d.compraCartaoId === compraId).delete();
    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);
  });
  if (database === db) notificarAlteracaoDados();
}

/**
 * B07: Registra pagamento total ou parcial da fatura sem duplicar despesas.
 * Bloqueia pagamentos acidentais superiores ao saldo devido, salvo quando `permitirExcedente: true`
 * (caso em que o excedente é registrado separadamente em `creditoExcedenteCentavos`).
 */
export async function pagarFatura(
  faturaId: string,
  valorCentavos: Centavos,
  dataPagamento: DataISO,
  formaPagamento: Exclude<FormaPagamento, 'credito'> = 'pix',
  database: ContasDatabase = db,
  opcoes?: { permitirExcedente?: boolean }
): Promise<Fatura> {
  if (valorCentavos <= 0 || !Number.isSafeInteger(valorCentavos)) {
    throw new RangeError('Valor de pagamento inválido.');
  }

  const agoraIso = new Date().toISOString();

  const faturaAtualizada = await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      dataPagamento,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    const fatura = await database.faturas.get(faturaId);
    if (!fatura) throw new Error('Fatura não encontrada.');

    const parcelasFatura = await database.parcelasCartao
      .where('faturaId')
      .equals(fatura.id)
      .toArray();
    const totalFatura = parcelasFatura.reduce(
      (acc, p) => acc + valorLiquidoParcela(p),
      0
    );

    const pagamentosAtuais = await database.pagamentosFatura
      .where('faturaId')
      .equals(fatura.id)
      .toArray();
    const totalPagoAtual = pagamentosAtuais.reduce(
      (acc, pg) => acc + pg.valorCentavos,
      0
    );
    const saldoDevido = Math.max(0, totalFatura - totalPagoAtual);

    if (!opcoes?.permitirExcedente && valorCentavos > saldoDevido) {
      throw new RangeError(
        `Pagamento (${valorCentavos}c) superior ao saldo devido da fatura (${saldoDevido}c).`
      );
    }

    const pagamento: PagamentoFatura = {
      id: gerarId('pgfat'),
      faturaId: fatura.id,
      cartaoId: fatura.cartaoId,
      dataPagamento,
      valorCentavos,
      formaPagamento,
      criadoEm: agoraIso,
    };
    await database.pagamentosFatura.add(pagamento);

    await sincronizarFaturasAfetadas(database, [fatura.id], agoraIso, dataPagamento);
    const atualizada = await database.faturas.get(fatura.id);
    if (!atualizada) throw new Error('Fatura não encontrada após atualização.');
    return atualizada;
  });

  if (database === db) notificarAlteracaoDados();
  return faturaAtualizada;
}

/**
 * B08: Estorno integral preservando histórico original da compra e recalculando todas as faturas afetadas.
 */
export async function estornarCompraCartao(
  compraCartaoId: string,
  database: ContasDatabase = db,
  dataEvento?: DataISO
): Promise<void> {
  const agoraIso = new Date().toISOString();
  await alteracaoAtomica(database, async () => {
    const compra = await database.comprasCartao.get(compraCartaoId);
    if (!compra) return;

    const saldoRestanteEstorno = Math.max(
      0,
      compra.valorTotalCentavos - (compra.valorEstornadoCentavos ?? 0)
    );
    const eventoEstorno: EventoCompraCartao = {
      id: gerarId('evcc'),
      tipo: 'estorno_total',
      data: dataEvento ?? compra.dataCompra,
      valorCentavos: saldoRestanteEstorno,
      valorAnteriorCentavos: compra.valorTotalCentavos,
      observacao: 'Estorno integral da compra',
      registradoEm: agoraIso,
    };
    await database.comprasCartao.put({
      ...compra,
      estornada: true,
      valorEstornadoCentavos: compra.valorTotalCentavos,
      historicoEventos: [...(compra.historicoEventos ?? []), eventoEstorno],
      atualizadoEm: agoraIso,
    });

    const parcelas = await database.parcelasCartao
      .where('compraCartaoId')
      .equals(compraCartaoId)
      .toArray();
    const faturasAfetadas = parcelas.map((p) => p.faturaId);

    await database.parcelasCartao.bulkPut(
      parcelas.map((p) => ({
        ...p,
        estornada: true,
        valorEstornadoCentavos: p.valorCentavos,
        atualizadoEm: agoraIso,
      }))
    );

    await database.despesas.filter((d) => d.compraCartaoId === compraCartaoId).delete();

    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);
  });
  if (database === db) notificarAlteracaoDados();
}

/**
 * B08: Estorno parcial preservando compra original, abatendo parcelas de trás para frente e recalculando faturas.
 */
export async function estornarParcialCompraCartao(
  compraCartaoId: string,
  valorEstornoCentavos: Centavos,
  database: ContasDatabase = db,
  dataEvento?: DataISO
): Promise<void> {
  if (valorEstornoCentavos <= 0 || !Number.isSafeInteger(valorEstornoCentavos)) {
    throw new RangeError('Valor de estorno parcial inválido.');
  }
  const agoraIso = new Date().toISOString();

  await alteracaoAtomica(database, async () => {
    const compra = await database.comprasCartao.get(compraCartaoId);
    if (!compra) throw new Error('Compra não encontrada.');

    const jaEstornado = compra.valorEstornadoCentavos ?? 0;
    const saldoEstornavel = compra.valorTotalCentavos - jaEstornado;
    if (valorEstornoCentavos > saldoEstornavel) {
      throw new RangeError('Estorno parcial excede o valor restante da compra.');
    }

    const novoEstornadoTotal = jaEstornado + valorEstornoCentavos;
    const estornadaTotalmente = novoEstornadoTotal >= compra.valorTotalCentavos;

    const eventoParcial: EventoCompraCartao = {
      id: gerarId('evcc'),
      tipo: estornadaTotalmente ? 'estorno_total' : 'estorno_parcial',
      data: dataEvento ?? compra.dataCompra,
      valorCentavos: valorEstornoCentavos,
      valorAnteriorCentavos: compra.valorTotalCentavos,
      observacao: estornadaTotalmente
        ? 'Estorno parcial que completou 100% da compra'
        : 'Estorno parcial registrado',
      registradoEm: agoraIso,
    };
    await database.comprasCartao.put({
      ...compra,
      valorEstornadoCentavos: novoEstornadoTotal,
      estornada: estornadaTotalmente,
      historicoEventos: [...(compra.historicoEventos ?? []), eventoParcial],
      atualizadoEm: agoraIso,
    });

    const parcelas = (
      await database.parcelasCartao
        .where('compraCartaoId')
        .equals(compraCartaoId)
        .sortBy('numeroParcela')
    ).reverse();

    let restante = valorEstornoCentavos;
    const faturasAfetadas: string[] = [];

    for (const p of parcelas) {
      if (restante <= 0) break;
      const disponivel = valorLiquidoParcela(p);
      if (disponivel <= 0) continue;

      const abater = Math.min(disponivel, restante);
      const novoEstornadoParc = (p.valorEstornadoCentavos ?? 0) + abater;
      await database.parcelasCartao.put({
        ...p,
        valorEstornadoCentavos: novoEstornadoParc,
        estornada: novoEstornadoParc >= p.valorCentavos,
        atualizadoEm: agoraIso,
      });
      faturasAfetadas.push(p.faturaId);
      restante -= abater;
    }

    const despesa = await database.despesas
      .filter((d) => d.compraCartaoId === compraCartaoId)
      .first();
    if (despesa) {
      const valorLiquidoCompra = compra.valorTotalCentavos - novoEstornadoTotal;
      if (valorLiquidoCompra <= 0) {
        await database.despesas.delete(despesa.id);
      } else {
        await database.despesas.put({
          ...despesa,
          valorCentavos: valorLiquidoCompra,
          atualizadoEm: agoraIso,
        });
      }
    }

    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);
  });
  if (database === db) notificarAlteracaoDados();
}

/** B09: Antecipa parcelas futuras para uma fatura alvo recalculando origem e destino. */
export async function anteciparParcelasParaCompetencia(
  compraCartaoId: string,
  competenciaDestino: CompetenciaMensal,
  database: ContasDatabase = db
): Promise<void> {
  const agoraIso = new Date().toISOString();
  await alteracaoAtomica(database, async () => {
    const compra = await database.comprasCartao.get(compraCartaoId);
    if (!compra) throw new Error('Compra não encontrada.');
    const cartao = await database.cartoes.get(compra.cartaoId);
    if (!cartao) throw new Error('Cartão não encontrado.');

    const faturaDestino = await obterOuCriarFaturaAberta(
      database,
      cartao,
      competenciaDestino,
      agoraIso
    );

    const parcelasFuturas = await database.parcelasCartao
      .where('compraCartaoId')
      .equals(compraCartaoId)
      .filter((p) => !p.estornada && p.competencia > faturaDestino.competencia)
      .toArray();

    const faturasAfetadas = [faturaDestino.id];
    for (const p of parcelasFuturas) {
      if (await database.pagamentosFatura.where('faturaId').equals(p.faturaId).count())
        continue;
      faturasAfetadas.push(p.faturaId);
      await database.parcelasCartao.put({
        ...p,
        faturaId: faturaDestino.id,
        competencia: faturaDestino.competencia,
        antecipada: true,
        atualizadoEm: agoraIso,
      });
    }

    await sincronizarFaturasAfetadas(database, faturasAfetadas, agoraIso);
  });
  if (database === db) notificarAlteracaoDados();
}
