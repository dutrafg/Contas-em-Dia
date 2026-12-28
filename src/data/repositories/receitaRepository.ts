import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import { DATA_INICIO_EDICAO_2027, obterCompetencia, validarDataDentroDaEdicao } from '@/domain/finance/date';
import { MAX_CENTAVOS_SEGUROS } from '@/domain/finance/money';
import {
  calcularReservaReceita,
  obterPercentualReservaPadrao,
} from '@/domain/finance/receitas';
import type {
  AlunoSimplificado,
  Centavos,
  DataISO,
  OrigemReceita,
  Receita,
  Reserva,
  SituacaoReceita,
} from '@/domain/types/finance';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

interface NovaReceitaInput {
  descricao: string;
  origem: OrigemReceita;
  alunoId?: string;
  valorCentavos: Centavos;
  dataPrevista: DataISO;
  dataRecebimento?: DataISO;
  situacao: SituacaoReceita;
  percentualReservaOverride?: number;
  observacoes?: string;
}

export async function criarReceita(
  entrada: NovaReceitaInput,
  database: ContasDatabase = db
): Promise<Receita> {
  if (
    entrada.valorCentavos <= 0 ||
    !Number.isSafeInteger(entrada.valorCentavos) ||
    entrada.valorCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError('Valor da receita deve ser positivo em centavos inteiros dentro do limite seguro.');
  }
  if (!entrada.descricao.trim()) {
    throw new RangeError('Descrição da receita é obrigatória.');
  }

  const agoraIso = new Date().toISOString();
  const receitaCriada = await alteracaoAtomica(database, async () => {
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
      const valorReservadoCentavos = calcularReservaReceita(
        entrada.valorCentavos,
        percentual,
        entrada.situacao
      );

      const receita: Receita = {
        id: gerarId('rec'),
        descricao: entrada.descricao.trim(),
        origem: entrada.origem,
        alunoId: entrada.alunoId,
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
        observacoes: entrada.observacoes?.trim() || undefined,
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      };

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
          criadoEm: agoraIso,
          atualizadoEm: agoraIso,
        };
        await database.reservas.add(reserva);
      }

      return receita;
    }
  );

  if (database === db) notificarAlteracaoDados();
  return receitaCriada;
}

export async function confirmarRecebimentoReceita(
  receitaId: string,
  dataRecebimento: DataISO,
  database: ContasDatabase = db
): Promise<Receita> {
  const agoraIso = new Date().toISOString();

  const atualizada = await alteracaoAtomica(database, async () => {
      const atual = await database.receitas.get(receitaId);
      if (!atual) throw new Error('Receita não encontrada.');
      const config = await database.configuracoes.get('principal');
      validarDataDentroDaEdicao(dataRecebimento, config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027);
      if (atual.situacao === 'recebida') return atual;

      const valorReservadoCentavos = calcularReservaReceita(
        atual.valorCentavos,
        atual.percentualReservaAplicado,
        'recebida'
      );

      const nova: Receita = {
        ...atual,
        situacao: 'recebida',
        dataRecebimento,
        competencia: obterCompetencia(dataRecebimento),
        valorReservadoCentavos,
        atualizadoEm: agoraIso,
      };

      await database.receitas.put(nova);

      if (valorReservadoCentavos > 0) {
        const reservaExistente = await database.reservas
          .where('receitaId')
          .equals(receitaId)
          .first();
        if (!reservaExistente) {
          await database.reservas.add({
            id: gerarId('res'),
            receitaId: nova.id,
            origem: nova.origem,
            competencia: nova.competencia,
            percentualAplicado: nova.percentualReservaAplicado,
            valorObrigatorioCentavos: valorReservadoCentavos,
            situacao: 'pendente',
            criadoEm: agoraIso,
            atualizadoEm: agoraIso,
          });
        }
      }

      return nova;
    }
  );

  if (database === db) notificarAlteracaoDados();
  return atualizada;
}

export async function excluirReceita(
  receitaId: string,
  database: ContasDatabase = db
): Promise<void> {
  await alteracaoAtomica(database, async () => {
    const reservas = await database.reservas.where('receitaId').equals(receitaId).toArray();
    for (const reserva of reservas) if (await database.aportes.where('reservaId').equals(reserva.id).count()) throw new Error('Receita vinculada a aporte; preserve o histórico.');
    await database.receitas.delete(receitaId);
    await database.reservas.where('receitaId').equals(receitaId).delete();
  });
  if (database === db) notificarAlteracaoDados();
}

export async function salvarAluno(
  nome: string,
  valorMensalPadraoCentavos?: Centavos,
  database: ContasDatabase = db
): Promise<AlunoSimplificado> {
  const agoraIso = new Date().toISOString();
  const aluno: AlunoSimplificado = {
    id: gerarId('alu'),
    nome: nome.trim(),
    ativo: true,
    valorMensalPadraoCentavos,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };
  await alteracaoAtomica(database, () => database.alunos.add(aluno));
  if (database === db) notificarAlteracaoDados();
  return aluno;
}

