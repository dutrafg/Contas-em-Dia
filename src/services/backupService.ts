import { z } from 'zod';
import {
  db,
  gerarChaveUnicaOrcamento,
  VERSAO_ESQUEMA_ATUAL,
  type ContasDatabase,
} from '@/data/database/schema';
import { REVISAO_ATUAL, VERSAO_APLICATIVO } from '@/data/database/seed';
import { formatarDataBR, obterCompetencia } from '@/domain/finance/date';
import {
  alunoSchema,
  aporteSchema,
  cartaoSchema,
  categoriaSchema,
  compraCartaoSchema,
  configuracaoSistemaSchema,
  despesaSchema,
  emergenciaSchema,
  faturaSchema,
  favoritoLancamentoSchema,
  investimentoSchema,
  metadadoSistemaSchema,
  orcamentoSchema,
  pagamentoFaturaSchema,
  parcelaCartaoSchema,
  receitaSchema,
  recorrenciaSchema,
  reservaSchema,
  resgateSchema,
} from '@/domain/validation/schemas';
import { notificarAlteracaoDados } from '@/services/crossTabSync';

/** Hash determinístico FNV-1a 32-bit para verificação de integridade offline do arquivo JSON. */
function calcularChecksum(texto: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const backupSchema = z.object({
  aplicativo: z.literal('Contas em Dia 2.0'),
  versaoApp: z.string().min(1),
  revisao: z.string().min(1),
  versaoEsquema: z.number().int().min(1),
  exportadoEm: z.string().min(1),
  checksum: z.string().length(8),
  dados: z.object({
    receitas: z.array(receitaSchema),
    alunos: z.array(alunoSchema),
    despesas: z.array(despesaSchema),
    categorias: z.array(categoriaSchema),
    cartoes: z.array(cartaoSchema),
    comprasCartao: z.array(compraCartaoSchema),
    parcelasCartao: z.array(parcelaCartaoSchema),
    faturas: z.array(faturaSchema),
    pagamentosFatura: z.array(pagamentoFaturaSchema),
    orcamentos: z.array(orcamentoSchema),
    reservas: z.array(reservaSchema),
    aportes: z.array(aporteSchema),
    investimentos: z.array(investimentoSchema),
    resgates: z.array(resgateSchema),
    emergencias: z.array(emergenciaSchema),
    recorrencias: z.array(recorrenciaSchema),
    favoritos: z.array(favoritoLancamentoSchema).optional().default([]),
    configuracoes: z.array(configuracaoSistemaSchema),
    metadados: z.array(metadadoSistemaSchema),
  }),
});

export interface ResumoValidacaoBackup {
  valido: boolean;
  erro?: string;
  versaoApp?: string;
  versaoEsquema?: number;
  exportadoEm?: string;
  totais?: {
    receitas: number;
    despesas: number;
    cartoes: number;
    investimentos: number;
    emergencias: number;
    categorias: number;
  };
}

/** Lê todas as tabelas dentro de uma transação já aberta (somente leitura ou leitura/escrita). */
async function lerSnapshotNoBanco(database: ContasDatabase) {
  return {
    receitas: await database.receitas.toArray(),
    alunos: await database.alunos.toArray(),
    despesas: await database.despesas.toArray(),
    categorias: await database.categorias.toArray(),
    cartoes: await database.cartoes.toArray(),
    comprasCartao: await database.comprasCartao.toArray(),
    parcelasCartao: await database.parcelasCartao.toArray(),
    faturas: await database.faturas.toArray(),
    pagamentosFatura: await database.pagamentosFatura.toArray(),
    orcamentos: await database.orcamentos.toArray(),
    reservas: await database.reservas.toArray(),
    aportes: await database.aportes.toArray(),
    investimentos: await database.investimentos.toArray(),
    resgates: await database.resgates.toArray(),
    emergencias: await database.emergencias.toArray(),
    recorrencias: await database.recorrencias.toArray(),
    favoritos: await database.favoritos.toArray(),
    configuracoes: await database.configuracoes.toArray(),
    metadados: await database.metadados.toArray(),
  };
}

function serializarBackup(dados: Awaited<ReturnType<typeof lerSnapshotNoBanco>>): string {
  const checksum = calcularChecksum(JSON.stringify(dados));
  const payload = {
    aplicativo: 'Contas em Dia 2.0' as const,
    versaoApp: VERSAO_APLICATIVO,
    revisao: REVISAO_ATUAL,
    versaoEsquema: VERSAO_ESQUEMA_ATUAL,
    exportadoEm: new Date().toISOString(),
    checksum,
    dados,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * B02: Exporta backup integral lendo todas as 18 tabelas dentro de uma única transação
 * consistente ('r') do IndexedDB, impedindo snapshots parcialmente atualizados.
 */
export async function exportarBackupJson(database: ContasDatabase = db): Promise<string> {
  const dados = await database.transaction('r', database.tables, async () =>
    lerSnapshotNoBanco(database)
  );
  return serializarBackup(dados);
}

/** Obtém a revisão monotônica atual do banco para detecção de concorrência na restauração (B14). */
export async function obterRevisaoBanco(database: ContasDatabase = db): Promise<number> {
  const meta = await database.metadados.get('revisao_banco');
  return meta ? Number(meta.valor) || 0 : 0;
}

function verificarIdsDuplicados(
  nomeEntidade: string,
  itens: Array<{ id?: string; chave?: string }>
): string | null {
  const vistos = new Set<string>();
  for (let i = 0; i < itens.length; i++) {
    const chave = itens[i]?.id ?? itens[i]?.chave ?? '';
    if (vistos.has(chave)) {
      return `Identificador duplicado em "${nomeEntidade}" (índice ${i}, id="${chave}").`;
    }
    vistos.add(chave);
  }
  return null;
}

/**
 * B01: Validação integral do backup — estrutura, versão, checksum, todos os registros via Zod,
 * duplicidades de IDs e integridade referencial entre entidades.
 */
export function validarBackupJson(conteudoJson: string): ResumoValidacaoBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(conteudoJson);
  } catch {
    return { valido: false, erro: 'Arquivo JSON inválido ou malformado.' };
  }

  if (typeof parsed === 'object' && parsed !== null) {
    const bruto = parsed as Record<string, unknown>;
    if (
      typeof bruto.versaoEsquema === 'number' &&
      bruto.versaoEsquema > VERSAO_ESQUEMA_ATUAL
    ) {
      return {
        valido: false,
        erro: `Versão de esquema v${bruto.versaoEsquema} superior à suportada (v${VERSAO_ESQUEMA_ATUAL}).`,
      };
    }
  }

  const validacao = backupSchema.safeParse(parsed);
  if (!validacao.success) {
    const primeiroErro = validacao.error.issues[0];
    const caminho = primeiroErro?.path.join('.') || 'raiz';
    return {
      valido: false,
      erro: `Registro inválido em "${caminho}": ${primeiroErro?.message ?? 'estrutura incompatível'}.`,
    };
  }

  const backup = validacao.data;
  const dadosBrutos = (parsed as { dados?: unknown }).dados;
  const checksumCalculado = calcularChecksum(JSON.stringify(dadosBrutos));
  if (checksumCalculado !== backup.checksum) {
    return {
      valido: false,
      erro: 'Falha na verificação de integridade (checksum divergente). Arquivo pode estar corrompido.',
    };
  }

  const d = backup.dados;

  // Verifica duplicidade de chaves primárias em todas as tabelas
  const checagensDuplicidade: Array<[string, Array<{ id?: string; chave?: string }>]> = [
    ['receitas', d.receitas],
    ['alunos', d.alunos],
    ['despesas', d.despesas],
    ['categorias', d.categorias],
    ['cartoes', d.cartoes],
    ['comprasCartao', d.comprasCartao],
    ['parcelasCartao', d.parcelasCartao],
    ['faturas', d.faturas],
    ['pagamentosFatura', d.pagamentosFatura],
    ['orcamentos', d.orcamentos],
    ['reservas', d.reservas],
    ['aportes', d.aportes],
    ['investimentos', d.investimentos],
    ['resgates', d.resgates],
    ['emergencias', d.emergencias],
    ['recorrencias', d.recorrencias],
    ['favoritos', d.favoritos],
    ['configuracoes', d.configuracoes],
    ['metadados', d.metadados],
  ];
  for (const [nome, lista] of checagensDuplicidade) {
    const erroDup = verificarIdsDuplicados(nome, lista);
    if (erroDup) return { valido: false, erro: erroDup };
  }

  // Verifica unicidade lógica de orçamentos (B15)
  const chavesOrc = new Set<string>();
  for (const orc of d.orcamentos) {
    const chave = gerarChaveUnicaOrcamento(orc.competencia, orc.escopo, orc.referenciaId);
    if (chavesOrc.has(chave)) {
      return {
        valido: false,
        erro: `Orçamento duplicado para a combinação "${chave}".`,
      };
    }
    chavesOrc.add(chave);
  }

  // Integridade referencial entre entidades
  const idsCategorias = new Set(d.categorias.map((c) => c.id));
  const idsCartoes = new Set(d.cartoes.map((c) => c.id));
  const idsCompras = new Set(d.comprasCartao.map((c) => c.id));
  const idsFaturas = new Set(d.faturas.map((f) => f.id));
  const idsReceitas = new Set(d.receitas.map((r) => r.id));
  const idsInvestimentos = new Set(d.investimentos.map((i) => i.id));
  const idsAlunos = new Set(d.alunos.map((a) => a.id));

  for (const desp of d.despesas) {
    if (!idsCategorias.has(desp.categoriaId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "despesas" (id="${desp.id}"): categoriaId="${desp.categoriaId}" não encontrada.`,
      };
    }
    if (desp.cartaoId && !idsCartoes.has(desp.cartaoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "despesas" (id="${desp.id}"): cartaoId="${desp.cartaoId}" não encontrado.`,
      };
    }
    if (desp.compraCartaoId && !idsCompras.has(desp.compraCartaoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "despesas" (id="${desp.id}"): compraCartaoId="${desp.compraCartaoId}" não encontrada.`,
      };
    }
  }

  for (const rec of d.receitas) {
    if (rec.alunoId && !idsAlunos.has(rec.alunoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "receitas" (id="${rec.id}"): alunoId="${rec.alunoId}" não encontrado.`,
      };
    }
  }

  for (const compra of d.comprasCartao) {
    if (!idsCartoes.has(compra.cartaoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "comprasCartao" (id="${compra.id}"): cartaoId="${compra.cartaoId}".`,
      };
    }
    if (!idsCategorias.has(compra.categoriaId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "comprasCartao" (id="${compra.id}"): categoriaId="${compra.categoriaId}".`,
      };
    }
  }

  for (const fat of d.faturas) {
    if (!idsCartoes.has(fat.cartaoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "faturas" (id="${fat.id}"): cartaoId="${fat.cartaoId}".`,
      };
    }
  }

  for (const parc of d.parcelasCartao) {
    if (
      !idsCompras.has(parc.compraCartaoId) ||
      !idsCartoes.has(parc.cartaoId) ||
      !idsFaturas.has(parc.faturaId)
    ) {
      return {
        valido: false,
        erro: `Referência inexistente em "parcelasCartao" (id="${parc.id}").`,
      };
    }
  }

  for (const pg of d.pagamentosFatura) {
    if (!idsFaturas.has(pg.faturaId) || !idsCartoes.has(pg.cartaoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "pagamentosFatura" (id="${pg.id}").`,
      };
    }
  }

  for (const res of d.reservas) {
    if (!idsReceitas.has(res.receitaId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "reservas" (id="${res.id}"): receitaId="${res.receitaId}".`,
      };
    }
  }

  for (const ap of d.aportes) {
    if (!idsInvestimentos.has(ap.investimentoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "aportes" (id="${ap.id}"): investimentoId="${ap.investimentoId}".`,
      };
    }
  }

  for (const resg of d.resgates) {
    if (!idsInvestimentos.has(resg.investimentoId)) {
      return {
        valido: false,
        erro: `Referência inexistente em "resgates" (id="${resg.id}"): investimentoId="${resg.investimentoId}".`,
      };
    }
  }

  // Validação semântica: relações cruzadas, totais e datas reais.
  const compras = new Map(d.comprasCartao.map((c) => [c.id, c]));
  const faturas = new Map(d.faturas.map((f) => [f.id, f]));
  const reservas = new Map(d.reservas.map((r) => [r.id, r]));
  const receitas = new Map(d.receitas.map((r) => [r.id, r]));
  const recorrencias = new Set(d.recorrencias.map((r) => r.id));
  const parcelasPorCompra = new Map<string, typeof d.parcelasCartao>();
  const somaFatura = new Map<string, number>();
  const pagamentos = new Map<string, number>();
  const erro = (mensagem: string) => ({ valido: false, erro: mensagem });
  const chavesFatura = new Set<string>();
  for (const fat of d.faturas) {
    const k = fat.cartaoId + '|' + fat.competencia;
    if (
      chavesFatura.has(k) ||
      fat.dataVencimento < fat.dataFechamento ||
      obterCompetencia(fat.dataFechamento) !== fat.competencia
    )
      return erro('Fatura duplicada ou datas incompatíveis: ' + fat.id);
    chavesFatura.add(k);
  }
  for (const p of d.parcelasCartao) {
    const c = compras.get(p.compraCartaoId)!,
      f = faturas.get(p.faturaId)!;
    if (
      c.cartaoId !== p.cartaoId ||
      f.cartaoId !== p.cartaoId ||
      f.competencia !== p.competencia ||
      p.totalParcelas !== c.quantidadeParcelas ||
      p.numeroParcela > p.totalParcelas ||
      (p.valorEstornadoCentavos ?? 0) > p.valorCentavos ||
      (p.estornada && (p.valorEstornadoCentavos ?? 0) !== p.valorCentavos)
    )
      return erro('Parcela incompatível: ' + p.id);
    const lista = parcelasPorCompra.get(c.id) ?? [];
    lista.push(p);
    parcelasPorCompra.set(c.id, lista);
    somaFatura.set(
      f.id,
      (somaFatura.get(f.id) ?? 0) +
        (p.estornada ? 0 : p.valorCentavos - (p.valorEstornadoCentavos ?? 0))
    );
  }
  for (const c of d.comprasCartao) {
    const ps = parcelasPorCompra.get(c.id) ?? [];
    if (
      ps.length !== c.quantidadeParcelas ||
      new Set(ps.map((p) => p.numeroParcela)).size !== ps.length ||
      ps.reduce((s, p) => s + p.valorCentavos, 0) !== c.valorTotalCentavos ||
      ps.reduce((s, p) => s + (p.valorEstornadoCentavos ?? 0), 0) !==
        (c.valorEstornadoCentavos ?? 0)
    )
      return erro('Total ou quantidade de parcelas incompatível: ' + c.id);
  }
  for (const p of d.pagamentosFatura) {
    if (faturas.get(p.faturaId)?.cartaoId !== p.cartaoId)
      return erro('Pagamento vinculado ao cartão errado: ' + p.id);
    pagamentos.set(p.faturaId, (pagamentos.get(p.faturaId) ?? 0) + p.valorCentavos);
  }
  for (const f of d.faturas) {
    const pg = pagamentos.get(f.id) ?? 0,
      total = somaFatura.get(f.id) ?? 0;
    if (
      f.valorPagoCentavos !== pg ||
      (f.creditoExcedenteCentavos ?? 0) !== Math.max(0, pg - total) ||
      (f.situacao === 'paga' && (pg < total || pg === 0)) ||
      (f.situacao === 'parcial' && !(pg > 0 && pg < total))
    )
      return erro('Valor ou situação de fatura incompatível: ' + f.id);
  }
  const reflexos = new Set<string>();
  for (const desp of d.despesas) {
    if (
      obterCompetencia(desp.data) !== desp.competencia ||
      (desp.recorrenciaId && !recorrencias.has(desp.recorrenciaId))
    )
      return erro('Competência ou recorrência inválida: ' + desp.id);
    if (desp.compraCartaoId) {
      const c = compras.get(desp.compraCartaoId)!;
      if (reflexos.has(c.id)) return erro('Compra com despesas duplicadas: ' + c.id);
      reflexos.add(c.id);
      if (
        c.estornada ||
        desp.formaPagamento !== 'credito' ||
        desp.situacao !== 'realizada'
      )
        return erro('Reflexo de compra inválido: ' + desp.id);
      if (
        c.cartaoId !== desp.cartaoId ||
        c.categoriaId !== desp.categoriaId ||
        c.dataCompra !== desp.data ||
        desp.valorCentavos !== c.valorTotalCentavos - (c.valorEstornadoCentavos ?? 0)
      )
        return erro('Despesa vinculada incompatível: ' + desp.id);
    }
  }
  for (const c of d.comprasCartao)
    if (
      !c.estornada &&
      c.valorTotalCentavos > (c.valorEstornadoCentavos ?? 0) &&
      !reflexos.has(c.id)
    )
      return erro('Compra sem despesa associada: ' + c.id);
  const receitaComReserva = new Set<string>();
  for (const r of d.reservas) {
    const rec = receitas.get(r.receitaId)!;
    if (
      receitaComReserva.has(r.receitaId) ||
      rec.situacao !== 'recebida' ||
      rec.valorReservadoCentavos !== r.valorObrigatorioCentavos ||
      rec.competencia !== r.competencia ||
      rec.origem !== r.origem
    )
      return erro('Reserva incompatível: ' + r.id);
    receitaComReserva.add(r.receitaId);
  }
  for (const r of d.receitas)
    if (
      obterCompetencia(r.dataRecebimento ?? r.dataPrevista) !== r.competencia ||
      (r.recorrenciaId && !recorrencias.has(r.recorrenciaId)) ||
      (r.valorReservadoCentavos > 0 && !receitaComReserva.has(r.id))
    )
      return erro('Receita com competência, recorrência ou reserva inválida: ' + r.id);
  for (const a of d.aportes)
    if (
      obterCompetencia(a.data) !== a.competencia ||
      (a.reservaId && !reservas.has(a.reservaId))
    )
      return erro('Aporte com referência inválida: ' + a.id);
  for (const r of d.resgates) {
    const temTributoInformado = r.irCentavos !== undefined || r.iofCentavos !== undefined;
    if (
      obterCompetencia(r.data) !== r.competencia ||
      r.valorLiquidoCentavos > r.valorBrutoCentavos ||
      (temTributoInformado &&
        r.valorLiquidoCentavos !==
          r.valorBrutoCentavos - (r.irCentavos ?? 0) - (r.iofCentavos ?? 0))
    )
      return erro('Resgate incompatível: ' + r.id);
  }
  for (const o of d.orcamentos)
    if (
      (o.escopo === 'cartao' && (!o.referenciaId || !idsCartoes.has(o.referenciaId))) ||
      (o.escopo === 'categoria' &&
        (!o.referenciaId || !idsCategorias.has(o.referenciaId)))
    )
      return erro('Orçamento com referência inválida: ' + o.id);
  for (const e of d.emergencias)
    if (
      obterCompetencia(e.dataRetirada) !== e.competencia ||
      e.valorRepostoCentavos > e.valorRetiradoCentavos ||
      (e.transferidaAoCaixa &&
        (e.origemReserva !== 'externa_pre_2027' ||
          (e.reposicoesCaixa ?? []).some((r) => r.data < e.dataRetirada) ||
          (e.reposicoesCaixa ?? []).reduce((s, r) => s + r.valorCentavos, 0) !==
            e.valorRepostoCentavos)) ||
      (!e.transferidaAoCaixa && (e.reposicoesCaixa?.length ?? 0) > 0) ||
      (e.categoriaId && !idsCategorias.has(e.categoriaId))
    )
      return erro('Reserva de emergência incompatível: ' + e.id);
  for (const r of d.recorrencias)
    if (
      (r.categoriaId && !idsCategorias.has(r.categoriaId)) ||
      (r.cartaoId && !idsCartoes.has(r.cartaoId))
    )
      return erro('Recorrência com referência inválida: ' + r.id);
  for (const c of d.configuracoes) {
    const pontos = c.serieHistoricaCdi ?? [];
    if (
      new Set(pontos.map((p) => p.data)).size !== pontos.length ||
      pontos.some(
        (p) => p.taxaAnualPercentual === undefined && p.taxaDiariaPercentual === undefined
      )
    )
      return erro('Histórico CDI inconsistente.');
  }
  return {
    valido: true,
    versaoApp: backup.versaoApp,
    versaoEsquema: backup.versaoEsquema,
    exportadoEm: backup.exportadoEm,
    totais: {
      receitas: d.receitas.length,
      despesas: d.despesas.length,
      cartoes: d.cartoes.length,
      investimentos: d.investimentos.length,
      emergencias: d.emergencias.length,
      categorias: d.categorias.length,
    },
  };
}

/**
 * B14: Restaura um backup validado de forma estritamente atômica.
 * - Valida integralmente antes de abrir a transação de escrita.
 * - Gera o backup preventivo, verifica revisão concorrente, limpa, grava e valida
 *   contagens finais DENTRO da mesma transação 'rw' (rollback integral em caso de erro).
 */
export async function restaurarBackupSeguro(
  conteudoJson: string,
  database: ContasDatabase = db,
  opcoes?: { revisaoEsperada?: number; injetarFalhaTeste?: boolean }
): Promise<{ backupPreventivoJson: string; resumo: ResumoValidacaoBackup }> {
  const resumo = validarBackupJson(conteudoJson);
  if (!resumo.valido) {
    throw new Error(resumo.erro ?? 'Backup inválido.');
  }

  const backup = backupSchema.parse(JSON.parse(conteudoJson));
  const d = backup.dados;
  const orcamentosNormalizados = d.orcamentos.map((o) => ({
    ...o,
    chaveUnica: gerarChaveUnicaOrcamento(o.competencia, o.escopo, o.referenciaId),
  }));

  let backupPreventivoJson = '';

  await database.transaction('rw', database.tables, async () => {
    const metaRev = await database.metadados.get('revisao_banco');
    const revisaoAtual = metaRev ? Number(metaRev.valor) || 0 : 0;

    if (
      opcoes?.revisaoEsperada !== undefined &&
      revisaoAtual !== opcoes.revisaoEsperada
    ) {
      throw new Error(
        'A base foi modificada após a confirmação inicial. Revalide o backup e confirme novamente.'
      );
    }

    // Leitura preventiva dentro da mesma transação 'rw' (zero janela de concorrência)
    const snapshotAnterior = await lerSnapshotNoBanco(database);
    backupPreventivoJson = serializarBackup(snapshotAnterior);

    for (const tabela of database.tables) {
      await tabela.clear();
    }

    if (d.categorias.length) await database.categorias.bulkAdd(d.categorias);
    if (d.configuracoes.length) await database.configuracoes.bulkAdd(d.configuracoes);
    if (d.metadados.length) await database.metadados.bulkAdd(d.metadados);
    if (d.alunos.length) await database.alunos.bulkAdd(d.alunos);
    if (d.receitas.length) await database.receitas.bulkAdd(d.receitas);
    if (d.despesas.length) await database.despesas.bulkAdd(d.despesas);
    if (d.cartoes.length) await database.cartoes.bulkAdd(d.cartoes);
    if (d.comprasCartao.length) await database.comprasCartao.bulkAdd(d.comprasCartao);
    if (d.faturas.length) await database.faturas.bulkAdd(d.faturas);
    if (d.parcelasCartao.length) await database.parcelasCartao.bulkAdd(d.parcelasCartao);
    if (d.pagamentosFatura.length)
      await database.pagamentosFatura.bulkAdd(d.pagamentosFatura);
    if (orcamentosNormalizados.length)
      await database.orcamentos.bulkAdd(orcamentosNormalizados);
    if (d.reservas.length) await database.reservas.bulkAdd(d.reservas);
    if (d.investimentos.length) await database.investimentos.bulkAdd(d.investimentos);
    if (d.aportes.length) await database.aportes.bulkAdd(d.aportes);
    if (d.resgates.length) await database.resgates.bulkAdd(d.resgates);
    if (d.emergencias.length) await database.emergencias.bulkAdd(d.emergencias);
    if (d.recorrencias.length) await database.recorrencias.bulkAdd(d.recorrencias);
    if (d.favoritos.length) await database.favoritos.bulkAdd(d.favoritos);

    if (opcoes?.injetarFalhaTeste) {
      throw new Error('Falha simulada durante restauração para validação de rollback.');
    }

    // Verificação final de integridade antes do commit
    const [qtdRec, qtdDesp, qtdCard] = await Promise.all([
      database.receitas.count(),
      database.despesas.count(),
      database.cartoes.count(),
    ]);
    if (
      qtdRec !== d.receitas.length ||
      qtdDesp !== d.despesas.length ||
      qtdCard !== d.cartoes.length
    ) {
      throw new Error('Divergência na verificação pós-restauração; operação revertida.');
    }

    await database.metadados.put({
      chave: 'revisao_banco',
      valor: String(revisaoAtual + 1),
      atualizadoEm: new Date().toISOString(),
    });
  });

  if (database === db) notificarAlteracaoDados();
  return { backupPreventivoJson, resumo };
}

/**
 * A11: Neutraliza injeção de fórmulas em células textuais CSV (=, +, -, @ e caracteres de controle)
 * sem alterar colunas numéricas ou datas legítimas.
 */
function escaparCsv(valor: string): string {
  // Remove caracteres de controle perigosos (exceto tab/quebra que viram espaço)
  let seguro = Array.from(valor.replace(/[\r\n\t]+/g, ' '))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  if (/^[\s]*[=+\-@]/.test(seguro)) {
    seguro = `'${seguro}`;
  }
  const limpo = seguro.replace(/"/g, '""');
  return `"${limpo}"`;
}

/** Exporta receitas e despesas em CSV (separador ; compatível com Excel em pt-BR). */
export async function exportarLancamentosCsv(
  database: ContasDatabase = db
): Promise<string> {
  const [receitas, despesas, categorias] = await database.transaction(
    'r',
    [database.receitas, database.despesas, database.categorias],
    async () =>
      Promise.all([
        database.receitas.toArray(),
        database.despesas.toArray(),
        database.categorias.toArray(),
      ])
  );
  const mapaCat = new Map(categorias.map((c) => [c.id, c.nome]));

  const linhas: string[] = [
    'Tipo;Data;Competência;Descrição;Categoria/Origem;Forma/Situação;Valor (R$)',
  ];

  for (const r of receitas) {
    linhas.push(
      [
        'Receita',
        formatarDataBR(r.dataRecebimento ?? r.dataPrevista),
        r.competencia,
        escaparCsv(r.descricao),
        r.origem,
        r.situacao,
        (r.valorCentavos / 100).toFixed(2).replace('.', ','),
      ].join(';')
    );
  }

  for (const d of despesas) {
    linhas.push(
      [
        'Despesa',
        formatarDataBR(d.data),
        d.competencia,
        escaparCsv(d.descricao),
        escaparCsv(mapaCat.get(d.categoriaId) ?? 'Outros'),
        `${d.formaPagamento} (${d.situacao})`,
        (-d.valorCentavos / 100).toFixed(2).replace('.', ','),
      ].join(';')
    );
  }

  return `\uFEFF${linhas.join('\n')}`;
}
