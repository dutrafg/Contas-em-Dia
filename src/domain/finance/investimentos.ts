import type {
  Aporte,
  Centavos,
  ConciliacaoSaldoBanco,
  DataISO,
  Investimento,
  NaturezaSaldoBanco,
  PontoTaxaCdi,
  Resgate,
} from '@/domain/types/finance';

/**
 * Tabela regressiva de IOF para renda fixa (< 30 dias corridos).
 * Fonte: Decreto nº 6.306/2007 (Anexo — Tabela Regressiva de IOF).
 */
const TABELA_IOF_PERCENTUAL: readonly number[] = [
  96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26,
  23, 20, 16, 13, 10, 6, 3,
];

/**
 * Alíquota regressiva de IR para renda fixa (Lei nº 11.033/2004):
 * - Até 180 dias: 22,5%
 * - 181 a 360 dias: 20,0%
 * - 361 a 720 dias: 17,5%
 * - Acima de 720 dias: 15,0%
 */
export function calcularAliquotaIR(diasCorridos: number): number {
  if (diasCorridos <= 180) return 22.5;
  if (diasCorridos <= 360) return 20.0;
  if (diasCorridos <= 720) return 17.5;
  return 15.0;
}

export function calcularAliquotaIOF(diasCorridos: number): number {
  if (diasCorridos <= 0) return 0;
  if (diasCorridos >= 30) return 0;
  return TABELA_IOF_PERCENTUAL[diasCorridos - 1] ?? 0;
}

function parseDataCivil(dataIso: DataISO): Date {
  const ano = Number(dataIso.slice(0, 4));
  const mes = Number(dataIso.slice(5, 7)) - 1;
  const dia = Number(dataIso.slice(8, 10));
  return new Date(ano, mes, dia);
}

function formatarDataCivil(d: Date): DataISO {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function contarDiasCorridos(dataInicio: DataISO, dataFim: DataISO): number {
  const inicio = parseDataCivil(dataInicio);
  const fim = parseDataCivil(dataFim);
  const diffMs = fim.getTime() - inicio.getTime();
  return Math.max(0, Math.round(diffMs / 86_400_000));
}

interface OpcoesCdi {
  taxaCdiAnualConstante?: number;
  serieHistoricaCdi?: PontoTaxaCdi[];
}

function normalizarOpcoesCdi(entrada?: number | OpcoesCdi): {
  taxaConstante: number | undefined;
  serieOrdenada: PontoTaxaCdi[];
} {
  if (typeof entrada === 'number') {
    return {
      taxaConstante: entrada > 0 ? entrada : undefined,
      serieOrdenada: [],
    };
  }
  if (!entrada) {
    return { taxaConstante: undefined, serieOrdenada: [] };
  }
  const serieValida = (entrada.serieHistoricaCdi ?? [])
    .filter(
      (p) =>
        (typeof p.taxaDiariaPercentual === 'number' && p.taxaDiariaPercentual >= 0) ||
        (typeof p.taxaAnualPercentual === 'number' && p.taxaAnualPercentual >= 0)
    )
    .sort((a, b) => a.data.localeCompare(b.data));

  return {
    taxaConstante:
      typeof entrada.taxaCdiAnualConstante === 'number' &&
      entrada.taxaCdiAnualConstante > 0
        ? entrada.taxaCdiAnualConstante
        : undefined,
    serieOrdenada: serieValida,
  };
}

/**
 * Busca a taxa vigente para um dia útil específico na série histórica.
 * Nunca inventa taxa para datas anteriores ao primeiro ponto da série.
 */
function obterFatorDiarioNaData(
  dataDiaUtil: DataISO,
  percentualCdi: number,
  serieOrdenada: PontoTaxaCdi[],
  taxaConstante: number | undefined
): { fator: number; lacuna: boolean } {
  const multCdi = percentualCdi / 100;

  if (serieOrdenada.length > 0) {
    // Busca binária do último ponto com p.data <= dataDiaUtil
    let esq = 0;
    let dir = serieOrdenada.length - 1;
    let indice = -1;
    while (esq <= dir) {
      const meio = (esq + dir) >> 1;
      const itemMeio = serieOrdenada[meio];
      if (itemMeio && itemMeio.data <= dataDiaUtil) {
        indice = meio;
        esq = meio + 1;
      } else {
        dir = meio - 1;
      }
    }

    const ponto = indice >= 0 ? serieOrdenada[indice] : undefined;
    if (ponto) {
      if (typeof ponto.taxaDiariaPercentual === 'number') {
        const taxaDia = (ponto.taxaDiariaPercentual / 100) * multCdi;
        return { fator: 1 + taxaDia, lacuna: ponto.data !== dataDiaUtil };
      }
      if (typeof ponto.taxaAnualPercentual === 'number') {
        const taxaAnual = (ponto.taxaAnualPercentual / 100) * multCdi;
        return { fator: Math.pow(1 + taxaAnual, 1 / 252), lacuna: false };
      }
    }

    // Sem ponto na série para esta data: não inventa taxa se não houver fallback explícito
    if (taxaConstante !== undefined) {
      const taxaAnual = (taxaConstante / 100) * multCdi;
      return { fator: Math.pow(1 + taxaAnual, 1 / 252), lacuna: true };
    }
    return { fator: 1, lacuna: true };
  }

  if (taxaConstante !== undefined) {
    const taxaAnual = (taxaConstante / 100) * multCdi;
    return { fator: Math.pow(1 + taxaAnual, 1 / 252), lacuna: false };
  }

  return { fator: 1, lacuna: false };
}

/**
 * Calcula o fator composto de rendimento entre (dataInicio, dataFim] iterando por dias úteis.
 * Suporta tanto taxa anual constante (estimativa simplificada) quanto série histórica variável (B13).
 */
function calcularFatorCompostoPeriodo(
  dataInicio: DataISO,
  dataFim: DataISO,
  percentualCdi: number,
  serieOrdenada: PontoTaxaCdi[],
  taxaConstante: number | undefined
): { fator: number; teveLacuna: boolean } {
  if (dataFim <= dataInicio) return { fator: 1, teveLacuna: false };

  // Otimização quando há apenas taxa constante (sem série histórica variável)
  if (serieOrdenada.length === 0) {
    if (taxaConstante === undefined) return { fator: 1, teveLacuna: false };
    const inicio = parseDataCivil(dataInicio);
    const fim = parseDataCivil(dataFim);
    let diasUteis = 0;
    const cursor = new Date(inicio.getTime());
    cursor.setDate(cursor.getDate() + 1);
    while (cursor <= fim) {
      const ds = cursor.getDay();
      if (ds !== 0 && ds !== 6) diasUteis += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
    const taxaAnual = (taxaConstante / 100) * (percentualCdi / 100);
    return { fator: Math.pow(1 + taxaAnual, diasUteis / 252), teveLacuna: false };
  }

  const inicio = parseDataCivil(dataInicio);
  const fim = parseDataCivil(dataFim);
  let fator = 1;
  let teveLacuna = false;
  const cursor = new Date(inicio.getTime());
  cursor.setDate(cursor.getDate() + 1);

  while (cursor <= fim) {
    const ds = cursor.getDay();
    if (ds !== 0 && ds !== 6) {
      const res = obterFatorDiarioNaData(
        formatarDataCivil(cursor),
        percentualCdi,
        serieOrdenada,
        taxaConstante
      );
      fator *= res.fator;
      if (res.lacuna) teveLacuna = true;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return { fator, teveLacuna };
}

/**
 * Resolve a conciliação bancária aplicável até a dataReferencia (B04 e B12).
 */
function obterConciliacaoAplicavel(
  investimento: Investimento,
  dataReferencia: DataISO
): {
  valorCentavos: Centavos;
  dataSaldoInformado: DataISO;
  natureza: NaturezaSaldoBanco;
} | null {
  const candidatas: Array<{
    valorCentavos: Centavos;
    dataSaldoInformado: DataISO;
    natureza: NaturezaSaldoBanco;
    ordem: string;
  }> = [];

  if (investimento.historicoConciliacoes && investimento.historicoConciliacoes.length > 0) {
    for (const c of investimento.historicoConciliacoes) {
      if (c.dataSaldoInformado <= dataReferencia) {
        candidatas.push({
          valorCentavos: c.valorCentavos,
          dataSaldoInformado: c.dataSaldoInformado,
          natureza: c.natureza,
          ordem: `${c.dataSaldoInformado}|${c.registradoEm}`,
        });
      }
    }
  }

  if (
    investimento.saldoInformadoBancoCentavos !== undefined &&
    investimento.dataSaldoInformado &&
    investimento.dataSaldoInformado <= dataReferencia
  ) {
    candidatas.push({
      valorCentavos: investimento.saldoInformadoBancoCentavos,
      dataSaldoInformado: investimento.dataSaldoInformado,
      natureza: investimento.naturezaSaldoInformado ?? 'liquido',
      ordem: `${investimento.dataSaldoInformado}|${investimento.atualizadoEm}`,
    });
  } else if (
    investimento.saldoInformadoBancoCentavos !== undefined &&
    !investimento.dataSaldoInformado &&
    investimento.dataInicio <= dataReferencia
  ) {
    // Registro legado sem dataSaldoInformado: ancora na data de início
    candidatas.push({
      valorCentavos: investimento.saldoInformadoBancoCentavos,
      dataSaldoInformado: investimento.dataInicio,
      natureza: investimento.naturezaSaldoInformado ?? 'liquido',
      ordem: `${investimento.dataInicio}|${investimento.atualizadoEm}`,
    });
  }

  if (candidatas.length === 0) return null;
  candidatas.sort((a, b) => a.ordem.localeCompare(b.ordem));
  const maisRecente = candidatas[candidatas.length - 1];
  if (!maisRecente) return null;
  return {
    valorCentavos: maisRecente.valorCentavos,
    dataSaldoInformado: maisRecente.dataSaldoInformado,
    natureza: maisRecente.natureza,
  };
}

interface PosicaoCdb {
  investimentoId: string;
  dataReferencia: DataISO;
  totalAportadoCentavos: Centavos;
  /** Principal ainda investido após abatimento proporcional de resgates (B03). */
  principalRemanescenteCentavos: Centavos;
  /** Alias mantido para compatibilidade com a UI (equivale a principalRemanescenteCentavos). */
  capitalLiquidoAportadoCentavos: Centavos;
  totalResgatadoBrutoCentavos: Centavos;
  totalResgatadoLiquidoCentavos: Centavos;
  tributosResgatesCentavos: Centavos;
  /** Rendimento bruto já realizado nos resgates ocorridos até dataReferencia (B03). */
  rendimentoRealizadoBrutoCentavos: Centavos;
  /** Rendimento bruto acumulado sobre o saldo remanescente na dataReferencia (B03). */
  rendimentoNaoRealizadoBrutoCentavos: Centavos;
  /** Rendimento bruto total (realizado + não realizado). */
  rendimentoBrutoAcumuladoTotalCentavos: Centavos;
  saldoInformadoBancoCentavos: Centavos | null;
  dataSaldoInformadoBanco: DataISO | null;
  naturezaSaldoInformado: NaturezaSaldoBanco | null;
  aportesPosConciliacaoCentavos: Centavos;
  resgatesPosConciliacaoCentavos: Centavos;
  saldoConciliadoAjustadoCentavos: Centavos | null;
  conciliacaoDesatualizada: boolean;
  possuiEstimativa: boolean;
  estimativaSimplificada: boolean;
  possuiLacunasCdi: boolean;
  metodoEstimativaCdi: 'serie_historica' | 'taxa_constante_simplificada' | 'sem_taxa';
  rendimentoBrutoEstimadoCentavos: Centavos;
  iofEstimadoCentavos: Centavos;
  irEstimadoCentavos: Centavos;
  rendimentoLiquidoEstimadoCentavos: Centavos;
  saldoBrutoEstimadoCentavos: Centavos;
  saldoLiquidoEstimadoCentavos: Centavos;
  /** Patrimônio exibido: prioriza conciliação bancária ajustada por movimentações posteriores (B04). */
  patrimonioConsideradoCentavos: Centavos;
  origemPatrimonio:
    | 'banco_real'
    | 'banco_conciliado_ajustado'
    | 'estimado_cdi'
    | 'capital_aportado';
}

interface LoteAporteInterno {
  dataAporte: DataISO;
  ultimaDataCalculo: DataISO;
  principalRemanescente: number;
  saldoBrutoAtual: number;
}

/**
 * Calcula posição de CDB atrelado ao CDI em regime de 252 dias úteis/ano.
 * Correções R13:
 * - B03: resgates abatem proporcionalmente principal e rendimento acumulado por lote.
 * - B04: conciliação bancária incorpora aportes e resgates posteriores sem duplicação.
 * - B12: filtragem temporal rigorosa até `dataReferencia`.
 * - B13: suporte a série histórica de CDI com sinalização explícita de estimativa simplificada.
 */
export function calcularPosicaoCdb(
  investimento: Investimento,
  aportes: Aporte[],
  resgates: Resgate[],
  taxaCdiOuOpcoes: number | OpcoesCdi | undefined,
  dataReferencia: DataISO
): PosicaoCdb {
  // B12: investimento ainda não existia na data de referência
  if (investimento.dataInicio > dataReferencia) {
    return {
      investimentoId: investimento.id,
      dataReferencia,
      totalAportadoCentavos: 0,
      principalRemanescenteCentavos: 0,
      capitalLiquidoAportadoCentavos: 0,
      totalResgatadoBrutoCentavos: 0,
      totalResgatadoLiquidoCentavos: 0,
      tributosResgatesCentavos: 0,
      rendimentoRealizadoBrutoCentavos: 0,
      rendimentoNaoRealizadoBrutoCentavos: 0,
      rendimentoBrutoAcumuladoTotalCentavos: 0,
      saldoInformadoBancoCentavos: null,
      dataSaldoInformadoBanco: null,
      naturezaSaldoInformado: null,
      aportesPosConciliacaoCentavos: 0,
      resgatesPosConciliacaoCentavos: 0,
      saldoConciliadoAjustadoCentavos: null,
      conciliacaoDesatualizada: false,
      possuiEstimativa: false,
      estimativaSimplificada: false,
      possuiLacunasCdi: false,
      metodoEstimativaCdi: 'sem_taxa',
      rendimentoBrutoEstimadoCentavos: 0,
      iofEstimadoCentavos: 0,
      irEstimadoCentavos: 0,
      rendimentoLiquidoEstimadoCentavos: 0,
      saldoBrutoEstimadoCentavos: 0,
      saldoLiquidoEstimadoCentavos: 0,
      patrimonioConsideradoCentavos: 0,
      origemPatrimonio: 'capital_aportado',
    };
  }

  // B12: filtrar rigorosamente aportes e resgates com data <= dataReferencia
  const aportesCdb = aportes
    .filter((a) => a.investimentoId === investimento.id && a.data <= dataReferencia)
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm));

  const resgatesCdb = resgates
    .filter((r) => r.investimentoId === investimento.id && r.data <= dataReferencia)
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm));

  const totalAportadoCentavos = aportesCdb.reduce((acc, a) => acc + a.valorCentavos, 0);
  const totalResgatadoBrutoCentavos = resgatesCdb.reduce(
    (acc, r) => acc + r.valorBrutoCentavos,
    0
  );
  const totalResgatadoLiquidoCentavos = resgatesCdb.reduce(
    (acc, r) => acc + r.valorLiquidoCentavos,
    0
  );
  const tributosResgatesCentavos = resgatesCdb.reduce(
    (acc, r) => acc + (r.irCentavos ?? 0) + (r.iofCentavos ?? 0),
    0
  );

  const { taxaConstante, serieOrdenada } = normalizarOpcoesCdi(taxaCdiOuOpcoes);
  const metodoEstimativaCdi: PosicaoCdb['metodoEstimativaCdi'] =
    serieOrdenada.length > 0
      ? 'serie_historica'
      : taxaConstante !== undefined
        ? 'taxa_constante_simplificada'
        : 'sem_taxa';
  const possuiTaxa = metodoEstimativaCdi !== 'sem_taxa';
  const estimativaSimplificada = metodoEstimativaCdi === 'taxa_constante_simplificada';

  // B03: simulação cronológica por lotes com resgate proporcional (principal + rendimento)
  type EventoCronologico =
    | { tipo: 'aporte'; data: DataISO; ordem: number; item: Aporte }
    | { tipo: 'resgate'; data: DataISO; ordem: number; item: Resgate };

  const eventos: EventoCronologico[] = [
    ...aportesCdb.map((item) => ({
      tipo: 'aporte' as const,
      data: item.data,
      ordem: 0, // aportes no mesmo dia entram antes dos resgates
      item,
    })),
    ...resgatesCdb.map((item) => ({
      tipo: 'resgate' as const,
      data: item.data,
      ordem: 1,
      item,
    })),
  ].sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);

  const lotes: LoteAporteInterno[] = [];
  let rendimentoRealizadoBruto = 0;
  let possuiLacunasCdi = false;

  const atualizarLotesAte = (dataAlvo: DataISO): void => {
    for (const lote of lotes) {
      if (lote.saldoBrutoAtual <= 0 || dataAlvo <= lote.ultimaDataCalculo) continue;
      if (possuiTaxa) {
        const { fator, teveLacuna } = calcularFatorCompostoPeriodo(
          lote.ultimaDataCalculo,
          dataAlvo,
          investimento.percentualCdi,
          serieOrdenada,
          taxaConstante
        );
        lote.saldoBrutoAtual *= fator;
        if (teveLacuna) possuiLacunasCdi = true;
      }
      lote.ultimaDataCalculo = dataAlvo;
    }
  };

  for (const ev of eventos) {
    atualizarLotesAte(ev.data);

    if (ev.tipo === 'aporte') {
      lotes.push({
        dataAporte: ev.data,
        ultimaDataCalculo: ev.data,
        principalRemanescente: ev.item.valorCentavos,
        saldoBrutoAtual: ev.item.valorCentavos,
      });
    } else {
      const totalBrutoAntes = lotes.reduce((acc, l) => acc + l.saldoBrutoAtual, 0);
      if (totalBrutoAntes <= 0) continue;

      const valorResgate = ev.item.valorBrutoCentavos;
      const fracaoResgatada = Math.min(1, valorResgate / totalBrutoAntes);

      for (const lote of lotes) {
        if (lote.saldoBrutoAtual <= 0) continue;
        const principalSaida = lote.principalRemanescente * fracaoResgatada;
        const brutoSaida = lote.saldoBrutoAtual * fracaoResgatada;
        const rendimentoSaida = Math.max(0, brutoSaida - principalSaida);

        lote.principalRemanescente = Math.max(0, lote.principalRemanescente - principalSaida);
        lote.saldoBrutoAtual = Math.max(0, lote.saldoBrutoAtual - brutoSaida);
        rendimentoRealizadoBruto += rendimentoSaida;
      }
    }
  }

  // Evolui todos os lotes remanescentes até a dataReferencia
  atualizarLotesAte(dataReferencia);

  let principalRemanescenteSoma = 0;
  let saldoBrutoSoma = 0;
  let iofTotal = 0;
  let irTotal = 0;

  for (const lote of lotes) {
    principalRemanescenteSoma += lote.principalRemanescente;
    saldoBrutoSoma += lote.saldoBrutoAtual;

    const rendimentoLote = Math.max(0, lote.saldoBrutoAtual - lote.principalRemanescente);
    if (rendimentoLote > 0 && possuiTaxa) {
      const diasCorridos = contarDiasCorridos(lote.dataAporte, dataReferencia);
      const iofLote = (rendimentoLote * calcularAliquotaIOF(diasCorridos)) / 100;
      const baseIr = Math.max(0, rendimentoLote - iofLote);
      const irLote = (baseIr * calcularAliquotaIR(diasCorridos)) / 100;
      iofTotal += iofLote;
      irTotal += irLote;
    }
  }

  const principalRemanescenteCentavos = Math.round(principalRemanescenteSoma);
  const saldoBrutoEstimadoCentavos = Math.round(saldoBrutoSoma);
  const rendimentoNaoRealizadoBrutoCentavos = Math.max(
    0,
    saldoBrutoEstimadoCentavos - principalRemanescenteCentavos
  );
  const rendimentoRealizadoBrutoCentavos = Math.round(rendimentoRealizadoBruto);
  const rendimentoBrutoAcumuladoTotalCentavos =
    rendimentoRealizadoBrutoCentavos + rendimentoNaoRealizadoBrutoCentavos;

  const iofEstimadoCentavos = Math.round(iofTotal);
  const irEstimadoCentavos = Math.round(irTotal);
  const rendimentoLiquidoEstimadoCentavos = Math.max(
    0,
    rendimentoNaoRealizadoBrutoCentavos - iofEstimadoCentavos - irEstimadoCentavos
  );
  const saldoLiquidoEstimadoCentavos =
    principalRemanescenteCentavos + rendimentoLiquidoEstimadoCentavos;

  // B04: conciliação bancária com incorporação de movimentações posteriores sem duplicação
  const conciliacao = obterConciliacaoAplicavel(investimento, dataReferencia);
  let aportesPosConciliacaoCentavos = 0;
  let resgatesPosConciliacaoCentavos = 0;
  let saldoConciliadoAjustadoCentavos: Centavos | null = null;
  let conciliacaoDesatualizada = false;

  if (conciliacao) {
    aportesPosConciliacaoCentavos = aportesCdb
      .filter((a) => a.data > conciliacao.dataSaldoInformado)
      .reduce((acc, a) => acc + a.valorCentavos, 0);

    resgatesPosConciliacaoCentavos = resgatesCdb
      .filter((r) => r.data > conciliacao.dataSaldoInformado)
      .reduce(
        (acc, r) =>
          acc +
          (conciliacao.natureza === 'bruto'
            ? r.valorBrutoCentavos
            : r.valorLiquidoCentavos),
        0
      );

    conciliacaoDesatualizada =
      conciliacao.dataSaldoInformado < dataReferencia;

    saldoConciliadoAjustadoCentavos = Math.max(
      0,
      conciliacao.valorCentavos +
        aportesPosConciliacaoCentavos -
        resgatesPosConciliacaoCentavos
    );
  }

  const possuiEstimativa = possuiTaxa && saldoBrutoEstimadoCentavos > 0;

  let patrimonioConsideradoCentavos: Centavos;
  let origemPatrimonio: PosicaoCdb['origemPatrimonio'];

  if (saldoConciliadoAjustadoCentavos !== null) {
    patrimonioConsideradoCentavos = saldoConciliadoAjustadoCentavos;
    origemPatrimonio = conciliacaoDesatualizada
      ? 'banco_conciliado_ajustado'
      : 'banco_real';
  } else if (possuiTaxa) {
    patrimonioConsideradoCentavos = saldoLiquidoEstimadoCentavos;
    origemPatrimonio = 'estimado_cdi';
  } else {
    patrimonioConsideradoCentavos = principalRemanescenteCentavos;
    origemPatrimonio = 'capital_aportado';
  }

  return {
    investimentoId: investimento.id,
    dataReferencia,
    totalAportadoCentavos,
    principalRemanescenteCentavos,
    capitalLiquidoAportadoCentavos: principalRemanescenteCentavos,
    totalResgatadoBrutoCentavos,
    totalResgatadoLiquidoCentavos,
    tributosResgatesCentavos,
    rendimentoRealizadoBrutoCentavos,
    rendimentoNaoRealizadoBrutoCentavos,
    rendimentoBrutoAcumuladoTotalCentavos,
    saldoInformadoBancoCentavos: conciliacao?.valorCentavos ?? null,
    dataSaldoInformadoBanco: conciliacao?.dataSaldoInformado ?? null,
    naturezaSaldoInformado: conciliacao?.natureza ?? null,
    aportesPosConciliacaoCentavos,
    resgatesPosConciliacaoCentavos,
    saldoConciliadoAjustadoCentavos,
    conciliacaoDesatualizada,
    possuiEstimativa,
    estimativaSimplificada,
    possuiLacunasCdi,
    metodoEstimativaCdi,
    rendimentoBrutoEstimadoCentavos: rendimentoNaoRealizadoBrutoCentavos,
    iofEstimadoCentavos,
    irEstimadoCentavos,
    rendimentoLiquidoEstimadoCentavos,
    saldoBrutoEstimadoCentavos,
    saldoLiquidoEstimadoCentavos,
    patrimonioConsideradoCentavos,
    origemPatrimonio,
  };
}

/**
 * Monta um registro de conciliação pronto para anexar ao histórico do investimento.
 */
export function criarRegistroConciliacao(
  id: string,
  valorCentavos: Centavos,
  dataSaldoInformado: DataISO,
  natureza: NaturezaSaldoBanco = 'liquido'
): ConciliacaoSaldoBanco {
  return {
    id,
    valorCentavos,
    dataSaldoInformado,
    natureza,
    registradoEm: new Date().toISOString(),
  };
}
