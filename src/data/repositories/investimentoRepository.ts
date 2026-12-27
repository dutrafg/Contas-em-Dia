import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import { obterCompetencia } from '@/domain/finance/date';
import { criarRegistroConciliacao } from '@/domain/finance/investimentos';
import type {
  Aporte,
  Centavos,
  DataISO,
  Emergencia,
  Investimento,
  NaturezaSaldoBanco,
  Resgate,
} from '@/domain/types/finance';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

interface NovoCdbInput {
  nome: string;
  instituicao?: string;
  percentualCdi: number;
  dataInicio: DataISO;
  dataVencimento?: DataISO;
  liquidez: 'diaria' | 'no_vencimento';
}

export async function criarInvestimentoCdb(
  entrada: NovoCdbInput,
  database: ContasDatabase = db
): Promise<Investimento> {
  const agoraIso = new Date().toISOString();
  const inv: Investimento = {
    id: gerarId('cdb'),
    nome: entrada.nome.trim(),
    instituicao: entrada.instituicao?.trim() || 'Banco Inter',
    tipo: 'cdb_cdi',
    percentualCdi: entrada.percentualCdi,
    dataInicio: entrada.dataInicio,
    dataVencimento: entrada.dataVencimento || undefined,
    liquidez: entrada.liquidez,
    ativo: true,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };
  await alteracaoAtomica(database, () => database.investimentos.add(inv));
  if (database === db) notificarAlteracaoDados();
  return inv;
}

export async function registrarAporte(
  entrada: {
    investimentoId: string;
    data: DataISO;
    valorCentavos: Centavos;
    origemRecurso: Aporte['origemRecurso'];
    reservaId?: string;
    observacoes?: string;
  },
  database: ContasDatabase = db
): Promise<Aporte> {
  const agoraIso = new Date().toISOString();

  const aporte = await alteracaoAtomica(database, async () => {
      if (!await database.investimentos.get(entrada.investimentoId)) throw new Error('Investimento inexistente.');
      if (entrada.reservaId && !await database.reservas.get(entrada.reservaId)) throw new Error('Reserva inexistente.');
      if (!Number.isSafeInteger(entrada.valorCentavos) || entrada.valorCentavos <= 0) throw new Error('Aporte inválido.');
      const novo: Aporte = {
        id: gerarId('ap'),
        investimentoId: entrada.investimentoId,
        reservaId: entrada.reservaId,
        data: entrada.data,
        competencia: obterCompetencia(entrada.data),
        valorCentavos: entrada.valorCentavos,
        origemRecurso: entrada.origemRecurso,
        observacoes: entrada.observacoes?.trim() || undefined,
        criadoEm: agoraIso,
      };
      await database.aportes.add(novo);

      if (entrada.reservaId) {
        const reserva = await database.reservas.get(entrada.reservaId);
        if (reserva) {
          const aportesReserva = await database.aportes
            .where('reservaId')
            .equals(reserva.id)
            .toArray();
          const totalAportado = aportesReserva.reduce((acc, a) => acc + a.valorCentavos, 0);
          await database.reservas.put({
            ...reserva,
            situacao:
              totalAportado >= reserva.valorObrigatorioCentavos ? 'cumprida' : 'parcial',
            atualizadoEm: agoraIso,
          });
        }
      }

      return novo;
    }
  );

  if (database === db) notificarAlteracaoDados();
  return aporte;
}

export async function registrarResgate(
  entrada: {
    investimentoId: string;
    data: DataISO;
    valorBrutoCentavos: Centavos;
    irCentavos?: Centavos;
    iofCentavos?: Centavos;
    motivo?: string;
  },
  database: ContasDatabase = db
): Promise<Resgate> {
  const ir = entrada.irCentavos ?? 0;
  const iof = entrada.iofCentavos ?? 0;
  const resgate: Resgate = {
    id: gerarId('resg'),
    investimentoId: entrada.investimentoId,
    data: entrada.data,
    competencia: obterCompetencia(entrada.data),
    valorBrutoCentavos: entrada.valorBrutoCentavos,
    irCentavos: ir || undefined,
    iofCentavos: iof || undefined,
    valorLiquidoCentavos: Math.max(0, entrada.valorBrutoCentavos - ir - iof),
    motivo: entrada.motivo?.trim() || undefined,
    criadoEm: new Date().toISOString(),
  };
  await alteracaoAtomica(database, async () => {
    if (!await database.investimentos.get(entrada.investimentoId)) throw new Error('Investimento inexistente.');
    if (![entrada.valorBrutoCentavos,ir,iof].every(Number.isSafeInteger) || entrada.valorBrutoCentavos <= 0 || ir < 0 || iof < 0 || ir+iof > entrada.valorBrutoCentavos) throw new Error('Resgate inválido.');
    await database.resgates.add(resgate);
  });
  if (database === db) notificarAlteracaoDados();
  return resgate;
}

export async function conciliarSaldoBanco(
  investimentoId: string,
  saldoInformadoBancoCentavos: Centavos,
  dataSaldoInformado: DataISO,
  natureza: NaturezaSaldoBanco = 'liquido',
  database: ContasDatabase = db
): Promise<void> {
  if (!Number.isSafeInteger(saldoInformadoBancoCentavos) || saldoInformadoBancoCentavos < 0) throw new Error('Saldo inválido.');
  await alteracaoAtomica(database, async () => {
  const atual = await database.investimentos.get(investimentoId);
  if (!atual) throw new Error('Investimento não encontrado.');

  const historicoAnterior = [...(atual.historicoConciliacoes ?? [])];
  // Preserva conciliação legada anterior caso ainda não conste no histórico
  if (
    historicoAnterior.length === 0 &&
    atual.saldoInformadoBancoCentavos !== undefined &&
    atual.dataSaldoInformado
  ) {
    historicoAnterior.push(
      criarRegistroConciliacao(
        gerarId('conc'),
        atual.saldoInformadoBancoCentavos,
        atual.dataSaldoInformado,
        atual.naturezaSaldoInformado ?? 'liquido'
      )
    );
  }

  const novoRegistro = criarRegistroConciliacao(
    gerarId('conc'),
    saldoInformadoBancoCentavos,
    dataSaldoInformado,
    natureza
  );
  const historicoAtualizado = [...historicoAnterior, novoRegistro].sort(
    (a, b) =>
      a.dataSaldoInformado.localeCompare(b.dataSaldoInformado) ||
      a.registradoEm.localeCompare(b.registradoEm)
  );
  const maisRecente = historicoAtualizado[historicoAtualizado.length - 1] ?? novoRegistro;

  await database.investimentos.put({
    ...atual,
    saldoInformadoBancoCentavos: maisRecente.valorCentavos,
    dataSaldoInformado: maisRecente.dataSaldoInformado,
    naturezaSaldoInformado: maisRecente.natureza,
    historicoConciliacoes: historicoAtualizado,
    atualizadoEm: new Date().toISOString(),
  });
  });
  if (database === db) notificarAlteracaoDados();
}

export async function registrarRetiradaEmergencia(
  entrada: {
    dataRetirada: DataISO;
    valorRetiradoCentavos: Centavos;
    motivo: string;
    categoriaId?: string;
    origemReserva: Emergencia['origemReserva'];
  },
  database: ContasDatabase = db
): Promise<Emergencia> {
  const agoraIso = new Date().toISOString();
  const registro: Emergencia = {
    id: gerarId('emg'),
    dataRetirada: entrada.dataRetirada,
    competencia: obterCompetencia(entrada.dataRetirada),
    valorRetiradoCentavos: entrada.valorRetiradoCentavos,
    valorRepostoCentavos: 0,
    motivo: entrada.motivo.trim(),
    categoriaId: entrada.categoriaId || undefined,
    origemReserva: entrada.origemReserva,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };
  await alteracaoAtomica(database, () => database.emergencias.add(registro));
  if (database === db) notificarAlteracaoDados();
  return registro;
}

export async function registrarReposicaoEmergencia(
  emergenciaId: string,
  valorRepostoAdicionalCentavos: Centavos,
  database: ContasDatabase = db
): Promise<Emergencia> {
  const atualizada = await alteracaoAtomica(database, async () => {
  const atual = await database.emergencias.get(emergenciaId);
  if (!atual) throw new Error('Registro de emergência não encontrado.');
  const nova: Emergencia = {
    ...atual,
    valorRepostoCentavos: Math.min(
      atual.valorRetiradoCentavos,
      atual.valorRepostoCentavos + Math.max(0, valorRepostoAdicionalCentavos)
    ),
    atualizadoEm: new Date().toISOString(),
  };
  await database.emergencias.put(nova);
  return nova;
  });
  if (database === db) notificarAlteracaoDados();
  return atualizada;
}
