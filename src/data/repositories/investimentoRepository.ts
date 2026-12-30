import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import {
  DATA_INICIO_EDICAO_2027,
  hojeCivil,
  obterCompetencia,
  validarDataDentroDaEdicao,
} from '@/domain/finance/date';
import {
  calcularPosicaoCdb,
  criarRegistroConciliacao,
} from '@/domain/finance/investimentos';
import { formatarMoedaBRL, MAX_CENTAVOS_SEGUROS } from '@/domain/finance/money';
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
  if (!entrada.nome.trim()) {
    throw new RangeError('Nome do investimento é obrigatório.');
  }
  if (
    !Number.isFinite(entrada.percentualCdi) ||
    entrada.percentualCdi <= 0 ||
    entrada.percentualCdi > 500
  ) {
    throw new RangeError('Percentual do CDI inválido.');
  }
  if (entrada.dataVencimento && entrada.dataVencimento < entrada.dataInicio) {
    throw new RangeError('Data de vencimento não pode ser anterior à data de início.');
  }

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
  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.dataInicio,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    await database.investimentos.add(inv);
  });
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
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.data,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    const inv = await database.investimentos.get(entrada.investimentoId);
    if (!inv) throw new Error('Investimento inexistente.');
    if (entrada.data < inv.dataInicio) {
      throw new RangeError(
        'Data do aporte não pode ser anterior ao início da aplicação.'
      );
    }
    if (entrada.reservaId && !(await database.reservas.get(entrada.reservaId))) {
      throw new Error('Reserva inexistente.');
    }
    if (
      !Number.isSafeInteger(entrada.valorCentavos) ||
      entrada.valorCentavos <= 0 ||
      entrada.valorCentavos > MAX_CENTAVOS_SEGUROS
    ) {
      throw new RangeError('Aporte inválido.');
    }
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
  });

  if (database === db) notificarAlteracaoDados();
  return aporte;
}

/**
 * R25 (A01/A02): Registra resgate validando teto de saldo verificável na data do resgate,
 * registrando bruto, IR, IOF e líquido efetivamente creditado sem inferir tributos zero quando desconhecidos.
 */
export async function registrarResgate(
  entrada: {
    investimentoId: string;
    data: DataISO;
    valorBrutoCentavos: Centavos;
    irCentavos?: Centavos;
    iofCentavos?: Centavos;
    valorLiquidoCentavos?: Centavos;
    tributosDesconhecidos?: boolean;
    /** Conciliação explícita de saldo bruto confirmado no banco antes do resgate quando rendimento real supera a estimativa. */
    conciliarSaldoBrutoAntesCentavos?: Centavos;
    motivo?: string;
  },
  database: ContasDatabase = db
): Promise<Resgate> {
  if (
    !Number.isSafeInteger(entrada.valorBrutoCentavos) ||
    entrada.valorBrutoCentavos <= 0 ||
    entrada.valorBrutoCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError('Valor bruto do resgate inválido.');
  }

  let irFinal: Centavos | undefined;
  let iofFinal: Centavos | undefined;
  let valorLiquidoFinal: Centavos;

  if (entrada.tributosDesconhecidos) {
    if (
      entrada.valorLiquidoCentavos === undefined ||
      !Number.isSafeInteger(entrada.valorLiquidoCentavos) ||
      entrada.valorLiquidoCentavos < 0 ||
      entrada.valorLiquidoCentavos > entrada.valorBrutoCentavos
    ) {
      throw new RangeError(
        'Quando os tributos são desconhecidos, informe o valor líquido efetivamente creditado (entre R$ 0,00 e o valor bruto).'
      );
    }
    irFinal = undefined;
    iofFinal = undefined;
    valorLiquidoFinal = entrada.valorLiquidoCentavos;
  } else {
    const ir = entrada.irCentavos;
    const iof = entrada.iofCentavos;
    if (ir !== undefined && (!Number.isSafeInteger(ir) || ir < 0)) {
      throw new RangeError('Valor de IR inválido.');
    }
    if (iof !== undefined && (!Number.isSafeInteger(iof) || iof < 0)) {
      throw new RangeError('Valor de IOF inválido.');
    }
    const somaTributos = (ir ?? 0) + (iof ?? 0);
    if (somaTributos > entrada.valorBrutoCentavos) {
      throw new RangeError('Soma de IR e IOF não pode exceder o valor bruto.');
    }

    if (entrada.valorLiquidoCentavos !== undefined) {
      if (
        !Number.isSafeInteger(entrada.valorLiquidoCentavos) ||
        entrada.valorLiquidoCentavos < 0 ||
        entrada.valorLiquidoCentavos > entrada.valorBrutoCentavos
      ) {
        throw new RangeError('Valor líquido do resgate inválido.');
      }
      if (ir !== undefined || iof !== undefined) {
        if (entrada.valorBrutoCentavos - somaTributos !== entrada.valorLiquidoCentavos) {
          throw new RangeError(
            'Conferência divergente: valor bruto menos IR e IOF deve coincidir com o valor líquido.'
          );
        }
        irFinal = ir;
        iofFinal = iof;
      } else if (entrada.valorLiquidoCentavos === entrada.valorBrutoCentavos) {
        irFinal = undefined;
        iofFinal = undefined;
      } else {
        // Líquido menor que bruto sem detalhamento de IR/IOF: não inferir tributos zero
        irFinal = undefined;
        iofFinal = undefined;
      }
      valorLiquidoFinal = entrada.valorLiquidoCentavos;
    } else {
      irFinal = ir && ir > 0 ? ir : undefined;
      iofFinal = iof && iof > 0 ? iof : undefined;
      valorLiquidoFinal = entrada.valorBrutoCentavos - somaTributos;
    }
  }

  const resgate: Resgate = {
    id: gerarId('resg'),
    investimentoId: entrada.investimentoId,
    data: entrada.data,
    competencia: obterCompetencia(entrada.data),
    valorBrutoCentavos: entrada.valorBrutoCentavos,
    irCentavos: irFinal,
    iofCentavos: iofFinal,
    valorLiquidoCentavos: valorLiquidoFinal,
    motivo: entrada.motivo?.trim() || undefined,
    criadoEm: new Date().toISOString(),
  };

  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.data,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    const inv = await database.investimentos.get(entrada.investimentoId);
    if (!inv) throw new Error('Investimento inexistente.');
    if (entrada.data < inv.dataInicio) {
      throw new RangeError(
        'Data do resgate não pode ser anterior à data de início da aplicação.'
      );
    }

    const [aportesInv, resgatesInv] = await Promise.all([
      database.aportes.where('investimentoId').equals(inv.id).toArray(),
      database.resgates.where('investimentoId').equals(inv.id).toArray(),
    ]);

    const posicaoNoDia = calcularPosicaoCdb(
      inv,
      aportesInv,
      resgatesInv,
      {
        taxaCdiAnualConstante: config?.taxaCdiAnualManual,
        serieHistoricaCdi: config?.serieHistoricaCdi,
      },
      entrada.data
    );

    const saldoVerificavelMaximo = Math.max(
      posicaoNoDia.principalRemanescenteCentavos,
      posicaoNoDia.saldoBrutoEstimadoCentavos,
      posicaoNoDia.saldoConciliadoAjustadoCentavos ?? 0
    );

    if (entrada.valorBrutoCentavos > saldoVerificavelMaximo) {
      const saldoConfirmado = entrada.conciliarSaldoBrutoAntesCentavos;
      if (
        saldoConfirmado !== undefined &&
        Number.isSafeInteger(saldoConfirmado) &&
        saldoConfirmado >= entrada.valorBrutoCentavos &&
        saldoConfirmado <= MAX_CENTAVOS_SEGUROS
      ) {
        const historicoAnterior = [...(inv.historicoConciliacoes ?? [])];
        const novoRegistro = criarRegistroConciliacao(
          gerarId('conc'),
          saldoConfirmado,
          entrada.data,
          'bruto'
        );
        const historicoAtualizado = [...historicoAnterior, novoRegistro].sort(
          (a, b) =>
            a.dataSaldoInformado.localeCompare(b.dataSaldoInformado) ||
            a.registradoEm.localeCompare(b.registradoEm)
        );
        const maisRecente =
          historicoAtualizado[historicoAtualizado.length - 1] ?? novoRegistro;
        await database.investimentos.put({
          ...inv,
          saldoInformadoBancoCentavos: maisRecente.valorCentavos,
          dataSaldoInformado: maisRecente.dataSaldoInformado,
          naturezaSaldoInformado: maisRecente.natureza,
          historicoConciliacoes: historicoAtualizado,
          atualizadoEm: new Date().toISOString(),
        });
      } else {
        throw new RangeError(
          `Resgate bruto (${formatarMoedaBRL(entrada.valorBrutoCentavos)}) excede o saldo verificável (${formatarMoedaBRL(saldoVerificavelMaximo)}) na data. Concilie o saldo real do banco antes de resgatar.`
        );
      }
    }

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
  if (
    !Number.isSafeInteger(saldoInformadoBancoCentavos) ||
    saldoInformadoBancoCentavos < 0 ||
    saldoInformadoBancoCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError('Saldo inválido.');
  }
  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      dataSaldoInformado,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    const atual = await database.investimentos.get(investimentoId);
    if (!atual) throw new Error('Investimento não encontrado.');
    if (dataSaldoInformado < atual.dataInicio) {
      throw new RangeError(
        'Data da conciliação não pode ser anterior ao início do investimento.'
      );
    }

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
    const maisRecente =
      historicoAtualizado[historicoAtualizado.length - 1] ?? novoRegistro;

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
    transferidaAoCaixa?: boolean;
  },
  database: ContasDatabase = db
): Promise<Emergencia> {
  if (
    !Number.isSafeInteger(entrada.valorRetiradoCentavos) ||
    entrada.valorRetiradoCentavos <= 0 ||
    entrada.valorRetiradoCentavos > MAX_CENTAVOS_SEGUROS
  ) {
    throw new RangeError('Valor da retirada de emergência inválido.');
  }
  if (!entrada.motivo.trim()) {
    throw new RangeError('Motivo da retirada de emergência é obrigatório.');
  }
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
    ...(entrada.transferidaAoCaixa && entrada.origemReserva === 'externa_pre_2027'
      ? { transferidaAoCaixa: true, reposicoesCaixa: [] }
      : {}),
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };
  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    validarDataDentroDaEdicao(
      entrada.dataRetirada,
      config?.dataInicioAcompanhamento ?? DATA_INICIO_EDICAO_2027
    );
    await database.emergencias.add(registro);
  });
  if (database === db) notificarAlteracaoDados();
  return registro;
}

export async function registrarReposicaoEmergencia(
  emergenciaId: string,
  valorRepostoAdicionalCentavos: Centavos,
  database: ContasDatabase = db,
  dataReposicao = hojeCivil()
): Promise<Emergencia> {
  if (
    !Number.isSafeInteger(valorRepostoAdicionalCentavos) ||
    valorRepostoAdicionalCentavos <= 0
  ) {
    throw new RangeError('Valor de reposição inválido.');
  }
  const atualizada = await alteracaoAtomica(database, async () => {
    const atual = await database.emergencias.get(emergenciaId);
    if (!atual) throw new Error('Registro de emergência não encontrado.');
    const incremento = Math.min(
      atual.valorRetiradoCentavos - atual.valorRepostoCentavos,
      valorRepostoAdicionalCentavos
    );
    if (incremento <= 0) return atual;
    if (atual.transferidaAoCaixa) {
      validarDataDentroDaEdicao(dataReposicao, atual.dataRetirada);
    }
    const nova: Emergencia = {
      ...atual,
      ...(atual.transferidaAoCaixa
        ? {
            reposicoesCaixa: [
              ...(atual.reposicoesCaixa ?? []),
              { data: dataReposicao, valorCentavos: incremento },
            ],
          }
        : {}),
      valorRepostoCentavos: Math.min(
        atual.valorRetiradoCentavos,
        atual.valorRepostoCentavos + valorRepostoAdicionalCentavos
      ),
      atualizadoEm: new Date().toISOString(),
    };
    await database.emergencias.put(nova);
    return nova;
  });
  if (database === db) notificarAlteracaoDados();
  return atualizada;
}
