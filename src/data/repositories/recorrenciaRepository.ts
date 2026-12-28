import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import {
  DATA_INICIO_EDICAO_2027,
  obterCompetencia,
  validarDataDentroDaEdicao,
} from '@/domain/finance/date';
import { MAX_CENTAVOS_SEGUROS } from '@/domain/finance/money';
import { obterDiasNoMes } from '@/domain/finance/mercado';
import {
  calcularReservaReceita,
  obterPercentualReservaPadrao,
} from '@/domain/finance/receitas';
import type {
  Centavos,
  CompetenciaMensal,
  DataISO,
  Despesa,
  FormaPagamento,
  OrigemReceita,
  Receita,
  Recorrencia,
  Reserva,
  SituacaoDespesa,
  SituacaoReceita,
  TipoDespesa,
} from '@/domain/types/finance';
import { recorrenciaSchema } from '@/domain/validation/schemas';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

export interface PreviaEdicaoRecorrencia {
  quantidade: number;
  competencias: CompetenciaMensal[];
}

interface FalhaRecorrenciaAutomatica {
  competencia: CompetenciaMensal;
  mensagem: string;
  ocorridaEm: string;
}

const STORAGE_FALHAS_RECORRENCIA = 'ced_falhas_recorrencia_v1';
let falhasRecorrenciaMemoria: FalhaRecorrenciaAutomatica[] = [];

export function registrarFalhaRecorrencia(
  competencia: CompetenciaMensal,
  erro: unknown
): FalhaRecorrenciaAutomatica {
  const mensagem =
    erro instanceof Error ? erro.message : 'Falha ao gerar recorrências automáticas.';
  const registro: FalhaRecorrenciaAutomatica = {
    competencia,
    mensagem,
    ocorridaEm: new Date().toISOString(),
  };
  falhasRecorrenciaMemoria = [registro, ...falhasRecorrenciaMemoria].slice(0, 10);
  try {
    sessionStorage.setItem(
      STORAGE_FALHAS_RECORRENCIA,
      JSON.stringify(falhasRecorrenciaMemoria)
    );
  } catch {
    // sessionStorage indisponível em ambiente de teste
  }
  return registro;
}

export function obterFalhasRecorrencia(): FalhaRecorrenciaAutomatica[] {
  if (falhasRecorrenciaMemoria.length > 0) return [...falhasRecorrenciaMemoria];
  try {
    const salvo = sessionStorage.getItem(STORAGE_FALHAS_RECORRENCIA);
    if (salvo) {
      const parsed = JSON.parse(salvo);
      if (Array.isArray(parsed)) {
        falhasRecorrenciaMemoria = parsed as FalhaRecorrenciaAutomatica[];
        return [...falhasRecorrenciaMemoria];
      }
    }
  } catch {
    // ignora
  }
  return [];
}

export function limparFalhasRecorrencia(): void {
  falhasRecorrenciaMemoria = [];
  try {
    sessionStorage.removeItem(STORAGE_FALHAS_RECORRENCIA);
  } catch {
    // ignora
  }
}

/**
 * Calcula quantas ocorrências já geradas e ainda previstas (não realizadas)
 * existem a partir de uma competência-base para prévia antes de edição em lote.
 */
export async function preverEdicaoOcorrenciasFuturas(
  recorrenciaId: string,
  competenciaBase: CompetenciaMensal,
  database: ContasDatabase = db
): Promise<PreviaEdicaoRecorrencia> {
  const rec = await database.recorrencias.get(recorrenciaId);
  if (!rec) return { quantidade: 0, competencias: [] };

  if (rec.tipoRegistro === 'receita') {
    const receitas = await database.receitas
      .filter(
        (r) =>
          r.recorrenciaId === recorrenciaId &&
          r.situacao === 'prevista' &&
          r.competencia >= competenciaBase
      )
      .toArray();
    const competencias = [...new Set(receitas.map((r) => r.competencia))].sort();
    return { quantidade: receitas.length, competencias };
  }

  const despesas = await database.despesas
    .filter(
      (d) =>
        d.recorrenciaId === recorrenciaId &&
        d.situacao === 'prevista' &&
        d.competencia >= competenciaBase
    )
    .toArray();
  const competencias = [...new Set(despesas.map((d) => d.competencia))].sort();
  return { quantidade: despesas.length, competencias };
}

export async function salvarRecorrencia(
  entrada: Omit<Recorrencia, 'id' | 'criadoEm' | 'atualizadoEm'>,
  id?: string,
  database: ContasDatabase = db,
  opcoes?: { atualizarPrevistasAPartirDe?: CompetenciaMensal }
) {
  const agora = new Date().toISOString();
  const registro = await alteracaoAtomica(database, async () => {
    const anterior = id ? await database.recorrencias.get(id) : undefined;
    if (id && !anterior) throw new Error('Recorrência não encontrada.');
    if (entrada.formaPagamento === 'credito') {
      throw new Error(
        'Despesa recorrente no cartão de crédito não é suportada diretamente; lance a compra na aba Cartões para manter o ciclo de fatura íntegro.'
      );
    }

    // C01: Preserva competenciasGeradas iniciais informadas na criação e faz união ordenada na edição.
    const competenciasGeradas = [
      ...new Set([
        ...(anterior?.competenciasGeradas ?? []),
        ...(entrada.competenciasGeradas ?? []),
      ]),
    ].sort();

    const novo = recorrenciaSchema.parse({
      ...entrada,
      id: id ?? gerarId('rr'),
      criadoEm: anterior?.criadoEm ?? agora,
      atualizadoEm: agora,
      competenciasGeradas,
    });
    if (novo.tipoRegistro === 'despesa' && !novo.categoriaId) {
      throw new Error('Informe categoria válida para despesa recorrente.');
    }
    if (novo.tipoRegistro === 'receita' && novo.alunoId) {
      const aluno = await database.alunos.get(novo.alunoId);
      if (!aluno) throw new Error('Aluno vinculado à recorrência não encontrado.');
    }
    if (
      novo.inicioCompetencia &&
      novo.fimCompetencia &&
      novo.fimCompetencia < novo.inicioCompetencia
    ) {
      throw new Error('Competência final não pode ser anterior ao início.');
    }
    await database.recorrencias.put(novo);

    // R30: atualização explícita somente de ocorrências futuras já geradas e ainda previstas
    const compBase = opcoes?.atualizarPrevistasAPartirDe;
    if (id && compBase) {
      const config = await database.configuracoes.get('principal');
      if (novo.tipoRegistro === 'receita') {
        const previstas = await database.receitas
          .filter(
            (r) =>
              r.recorrenciaId === novo.id &&
              r.situacao === 'prevista' &&
              r.competencia >= compBase
          )
          .toArray();
        const origem = novo.origemReceita ?? 'outra';
        const percentual = obterPercentualReservaPadrao(
          origem,
          config ?? { percentualReservaSalario: 10, percentualReservaPersonal: 30 }
        );
        for (const r of previstas) {
          const data = `${r.competencia}-${String(
            Math.min(novo.diaMes, obterDiasNoMes(r.competencia))
          ).padStart(2, '0')}`;
          await database.receitas.put({
            ...r,
            descricao: novo.descricao,
            valorCentavos: novo.valorCentavos,
            origem,
            alunoId: origem === 'personal' ? novo.alunoId : undefined,
            dataPrevista: data,
            percentualReservaAplicado: percentual,
            atualizadoEm: agora,
          });
        }
      } else if (novo.categoriaId) {
        const previstas = await database.despesas
          .filter(
            (d) =>
              d.recorrenciaId === novo.id &&
              d.situacao === 'prevista' &&
              d.competencia >= compBase
          )
          .toArray();
        for (const d of previstas) {
          const data = `${d.competencia}-${String(
            Math.min(novo.diaMes, obterDiasNoMes(d.competencia))
          ).padStart(2, '0')}`;
          await database.despesas.put({
            ...d,
            descricao: novo.descricao,
            valorCentavos: novo.valorCentavos,
            categoriaId: novo.categoriaId,
            formaPagamento: novo.formaPagamento ?? 'pix',
            data,
            atualizadoEm: agora,
          });
        }
      }
    }

    return novo;
  });
  if (database === db) notificarAlteracaoDados();
  return registro;
}

interface NovaDespesaRecorrenteInput {
  descricao: string;
  valorCentavos: Centavos;
  categoriaId: string;
  data: DataISO;
  formaPagamento: FormaPagamento;
  estabelecimento?: string;
  tipo: TipoDespesa;
  situacao: SituacaoDespesa;
  observacoes?: string;
}

/**
 * C01 + C03: Cria o lançamento inicial de despesa e a regra de recorrência
 * dentro de uma ÚNICA transação atômica, já vinculando `recorrenciaId` e
 * marcando a competência inicial em `competenciasGeradas`.
 */
export async function criarDespesaComRecorrencia(
  entrada: NovaDespesaRecorrenteInput,
  database: ContasDatabase = db,
  opcoes?: { injetarFalhaTeste?: boolean }
): Promise<{ despesa: Despesa; recorrencia: Recorrencia }> {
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
  if (entrada.formaPagamento === 'credito') {
    throw new Error(
      'Despesa recorrente no cartão de crédito não é suportada diretamente; lance a compra na aba Cartões para manter o ciclo de fatura íntegro.'
    );
  }

  const agora = new Date().toISOString();
  const resultado = await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.data,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    if (!(await database.categorias.get(entrada.categoriaId))) {
      throw new Error('Categoria inexistente.');
    }

    const competencia = obterCompetencia(entrada.data);
    const diaMes = Math.min(31, Math.max(1, Number(entrada.data.slice(8, 10)) || 1));
    const recorrenciaId = gerarId('rr');

    const recorrencia = recorrenciaSchema.parse({
      id: recorrenciaId,
      tipoRegistro: 'despesa',
      descricao: entrada.descricao.trim(),
      valorCentavos: entrada.valorCentavos,
      diaMes,
      ativa: true,
      inicioCompetencia: competencia,
      competenciasGeradas: [competencia],
      categoriaId: entrada.categoriaId,
      formaPagamento: entrada.formaPagamento,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    const despesa: Despesa = {
      id: `${recorrenciaId}-${competencia}`,
      descricao: entrada.descricao.trim(),
      valorCentavos: entrada.valorCentavos,
      categoriaId: entrada.categoriaId,
      data: entrada.data,
      competencia,
      formaPagamento: entrada.formaPagamento,
      estabelecimento: entrada.estabelecimento?.trim() || undefined,
      tipo: entrada.tipo,
      situacao: entrada.situacao,
      recorrenciaId,
      observacoes: entrada.observacoes?.trim() || undefined,
      criadoEm: agora,
      atualizadoEm: agora,
    };

    await database.recorrencias.add(recorrencia);
    if (opcoes?.injetarFalhaTeste) {
      throw new Error('Falha simulada na transação atômica de despesa recorrente.');
    }
    await database.despesas.add(despesa);

    return { despesa, recorrencia };
  });

  if (database === db) notificarAlteracaoDados();
  return resultado;
}

interface NovaReceitaRecorrenteInput {
  descricao: string;
  origem: OrigemReceita;
  valorCentavos: Centavos;
  dataPrevista: DataISO;
  dataRecebimento?: DataISO;
  situacao: SituacaoReceita;
  percentualReservaOverride?: number;
  observacoes?: string;
}

/**
 * C01 + C03: Cria a receita inicial (com reserva obrigatória se recebida) e a
 * regra de recorrência em uma ÚNICA transação atômica.
 */
export async function criarReceitaComRecorrencia(
  entrada: NovaReceitaRecorrenteInput,
  database: ContasDatabase = db,
  opcoes?: { injetarFalhaTeste?: boolean }
): Promise<{ receita: Receita; recorrencia: Recorrencia }> {
  if (
    entrada.valorCentavos <= 0 ||
    !Number.isSafeInteger(entrada.valorCentavos) ||
    entrada.valorCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError(
      'Valor da receita deve ser positivo em centavos inteiros dentro do limite seguro.'
    );
  }
  if (!entrada.descricao.trim()) {
    throw new RangeError('Descrição da receita é obrigatória.');
  }

  const agora = new Date().toISOString();
  const resultado = await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    const dataInicio = config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027;
    validarDataDentroDaEdicao(entrada.dataPrevista, dataInicio);
    if (entrada.dataRecebimento) {
      validarDataDentroDaEdicao(entrada.dataRecebimento, dataInicio);
    }

    const percentual =
      entrada.percentualReservaOverride ??
      obterPercentualReservaPadrao(
        entrada.origem,
        config ?? { percentualReservaSalario: 10, percentualReservaPersonal: 30 }
      );
    const dataBase =
      entrada.situacao === 'recebida'
        ? (entrada.dataRecebimento ?? entrada.dataPrevista)
        : entrada.dataPrevista;
    const competencia = obterCompetencia(dataBase);
    const diaMes = Math.min(31, Math.max(1, Number(dataBase.slice(8, 10)) || 1));
    const valorReservadoCentavos = calcularReservaReceita(
      entrada.valorCentavos,
      percentual,
      entrada.situacao
    );
    const recorrenciaId = gerarId('rr');

    const recorrencia = recorrenciaSchema.parse({
      id: recorrenciaId,
      tipoRegistro: 'receita',
      descricao: entrada.descricao.trim(),
      valorCentavos: entrada.valorCentavos,
      diaMes,
      ativa: true,
      inicioCompetencia: competencia,
      competenciasGeradas: [competencia],
      origemReceita: entrada.origem,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    const receita: Receita = {
      id: `${recorrenciaId}-${competencia}`,
      descricao: entrada.descricao.trim(),
      origem: entrada.origem,
      valorCentavos: entrada.valorCentavos,
      dataPrevista: entrada.dataPrevista,
      dataRecebimento:
        entrada.situacao === 'recebida'
          ? (entrada.dataRecebimento ?? entrada.dataPrevista)
          : undefined,
      competencia,
      situacao: entrada.situacao,
      percentualReservaAplicado: percentual,
      valorReservadoCentavos,
      recorrenciaId,
      observacoes: entrada.observacoes?.trim() || undefined,
      criadoEm: agora,
      atualizadoEm: agora,
    };

    await database.recorrencias.add(recorrencia);
    if (opcoes?.injetarFalhaTeste) {
      throw new Error('Falha simulada na transação atômica de receita recorrente.');
    }
    await database.receitas.add(receita);

    if (receita.situacao === 'recebida' && valorReservadoCentavos > 0) {
      const reserva: Reserva = {
        id: gerarId('res'),
        receitaId: receita.id,
        origem: receita.origem,
        competencia: receita.competencia,
        percentualAplicado: percentual,
        valorObrigatorioCentavos: valorReservadoCentavos,
        situacao: 'pendente',
        criadoEm: agora,
        atualizadoEm: agora,
      };
      await database.reservas.add(reserva);
    }

    return { receita, recorrencia };
  });

  if (database === db) notificarAlteracaoDados();
  return resultado;
}

/**
 * C02: Exclui a regra de recorrência preservando integralmente as ocorrências históricas
 * já lançadas e desvinculando `recorrenciaId` para manter integridade referencial e
 * backups 100% válidos.
 */
export async function excluirRecorrencia(
  id: string,
  database: ContasDatabase = db
): Promise<void> {
  const agora = new Date().toISOString();
  await alteracaoAtomica(database, async () => {
    const existente = await database.recorrencias.get(id);
    if (!existente) throw new Error('Recorrência não encontrada.');

    // Desvincula ocorrências históricas sem apagá-las nem alterar seus valores financeiros
    const despesasVinculadas = await database.despesas
      .filter((d) => d.recorrenciaId === id)
      .toArray();
    for (const d of despesasVinculadas) {
      const { recorrenciaId: _removido, ...restante } = d;
      void _removido;
      await database.despesas.put({ ...restante, atualizadoEm: agora });
    }

    const receitasVinculadas = await database.receitas
      .filter((r) => r.recorrenciaId === id)
      .toArray();
    for (const r of receitasVinculadas) {
      const { recorrenciaId: _removido, ...restante } = r;
      void _removido;
      await database.receitas.put({ ...restante, atualizadoEm: agora });
    }

    await database.recorrencias.delete(id);
  });
  if (database === db) notificarAlteracaoDados();
}

/**
 * Prevê ocorrências sem marcá-las como pagas/recebidas.
 * O registro de `competenciasGeradas` sobrevive à exclusão de uma ocorrência,
 * impedindo sua recriação automática. Também verifica vínculos existentes
 * (`recorrenciaId` + `competencia`) para garantir idempotência absoluta.
 */
export async function gerarRecorrenciasMes(
  competencia: CompetenciaMensal,
  database: ContasDatabase = db
) {
  const total = await alteracaoAtomica(database, async () => {
    let geradas = 0;
    const config = await database.configuracoes.get('principal');
    for (const r of await database.recorrencias.toArray()) {
      if (
        !r.ativa ||
        (r.inicioCompetencia && competencia < r.inicioCompetencia) ||
        (r.fimCompetencia && competencia > r.fimCompetencia) ||
        r.competenciasGeradas?.includes(competencia)
      )
        continue;
      const data = `${competencia}-${String(Math.min(r.diaMes, obterDiasNoMes(competencia))).padStart(2, '0')}`;
      const id = `${r.id}-${competencia}`;
      const agora = new Date().toISOString();
      const base = {
        id,
        descricao: r.descricao,
        valorCentavos: r.valorCentavos,
        competencia,
        recorrenciaId: r.id,
        criadoEm: agora,
        atualizadoEm: agora,
      };
      if (r.tipoRegistro === 'receita') {
        const origem = r.origemReceita ?? 'outra';
        const jaExiste =
          Boolean(await database.receitas.get(id)) ||
          (await database.receitas
            .filter(
              (item) =>
                item.recorrenciaId === r.id &&
                obterCompetencia(item.dataPrevista) === competencia
            )
            .count()) > 0;
        if (!jaExiste) {
          await database.receitas.add({
            ...base,
            origem,
            alunoId: origem === 'personal' ? r.alunoId : undefined,
            dataPrevista: data,
            situacao: 'prevista',
            percentualReservaAplicado: obterPercentualReservaPadrao(
              origem,
              config ?? { percentualReservaSalario: 10, percentualReservaPersonal: 30 }
            ),
            valorReservadoCentavos: 0,
          });
          geradas++;
        }
      } else {
        if (
          !r.categoriaId ||
          !(await database.categorias.get(r.categoriaId)) ||
          r.formaPagamento === 'credito'
        )
          throw new Error('Categoria ou forma de pagamento inválida na recorrência.');
        const jaExiste =
          Boolean(await database.despesas.get(id)) ||
          (await database.despesas
            .filter(
              (item) => item.recorrenciaId === r.id && item.competencia === competencia
            )
            .count()) > 0;
        if (!jaExiste) {
          await database.despesas.add({
            ...base,
            categoriaId: r.categoriaId,
            data,
            formaPagamento: r.formaPagamento ?? 'pix',
            tipo: 'fixa',
            situacao: 'prevista',
          });
          geradas++;
        }
      }
      await database.recorrencias.put({
        ...r,
        competenciasGeradas: [
          ...new Set([...(r.competenciasGeradas ?? []), competencia]),
        ].sort(),
        atualizadoEm: agora,
      });
    }
    return geradas;
  });
  if (database === db && total) notificarAlteracaoDados();
  return total;
}
