import {
  calcularResumoCartao,
  distribuirCreditosFaturas,
} from '@/domain/finance/cartoes';
import {
  COMPETENCIA_INICIAL_2027,
  deslocarCompetencia,
  referenciaCompetencia,
} from '@/domain/finance/date';
import { CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { movimentacaoCaixaEmergencia } from './emergencia';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import type {
  Aporte,
  Emergencia,
  Cartao,
  Categoria,
  Centavos,
  CompetenciaMensal,
  Despesa,
  Fatura,
  PagamentoFatura,
  ParcelaCartao,
  Receita,
  Reserva,
  Resgate,
} from '@/domain/types/finance';

export interface CategoriaFechamento {
  categoriaId: string;
  nome: string;
  totalCentavos: Centavos;
  percentual: number;
}

export interface ResumoFechamentoMensal {
  competencia: CompetenciaMensal;
  competenciaAnterior: CompetenciaMensal | null;
  receitasRecebidasCentavos: Centavos;
  receitasPrevistasCentavos: Centavos;
  despesasPagasCentavos: Centavos;
  compromissosPendentesCentavos: Centavos;
  gastoMercadoCentavos: Centavos;
  gastoCartoesCentavos: Centavos;
  reservaObrigatoriaCentavos: Centavos;
  aportesMesCentavos: Centavos;
  resgatesMesCentavos: Centavos;
  transferenciasEmergenciaCentavos: Centavos;
  reservaPendenteCentavos: Centavos;
  resultadoCaixaMesCentavos: Centavos;
  variacaoDespesasMesAnteriorCentavos: Centavos | null;
  variacaoReceitasMesAnteriorCentavos: Centavos | null;
  porCategoria: CategoriaFechamento[];
}

export function calcularFechamentoMensal(entrada: {
  competencia: CompetenciaMensal;
  receitas: Receita[];
  despesas: Despesa[];
  categorias: Categoria[];
  cartoes: Cartao[];
  faturas: Fatura[];
  parcelasCartao: ParcelaCartao[];
  pagamentosFatura: PagamentoFatura[];
  reservas: Reserva[];
  aportes: Aporte[];
  resgates: Resgate[];
  emergencias?: Emergencia[];
}): ResumoFechamentoMensal {
  const { competencia } = entrada;
  const competenciaAnterior =
    competencia > COMPETENCIA_INICIAL_2027 ? deslocarCompetencia(competencia, -1) : null;

  const receitasMes = entrada.receitas.filter((r) => r.competencia === competencia);
  const despesasMes = entrada.despesas.filter((d) => d.competencia === competencia);
  const reservasMes = entrada.reservas.filter((r) => r.competencia === competencia);
  const aportesMes = entrada.aportes.filter((a) => a.competencia === competencia);
  const resgatesMes = entrada.resgates.filter((r) => r.competencia === competencia);

  const resumoRec = resumirReceitasCompetencia(receitasMes, reservasMes, aportesMes);

  // Não duplica pagamento de fatura nem despesa no cartão já contabilizada via fatura
  const despesasPagasCentavos = despesasMes
    .filter((d) => d.situacao === 'realizada' && !d.compraCartaoId)
    .reduce((acc, d) => acc + d.valorCentavos, 0);

  const pagamentosFaturaMes = entrada.pagamentosFatura
    .filter((p) => p.dataPagamento.startsWith(competencia))
    .reduce((acc, p) => acc + p.valorCentavos, 0);

  const saidasCaixaMes = despesasPagasCentavos + pagamentosFaturaMes;

  const creditos = distribuirCreditosFaturas(
    entrada.faturas,
    entrada.parcelasCartao,
    entrada.pagamentosFatura
  );
  const faturasPendentes = entrada.faturas
    .filter((f) => f.dataVencimento.startsWith(competencia))
    .reduce((s, f) => s + (creditos.porFatura.get(f.id)?.saldo ?? 0), 0);
  const compromissosPendentesCentavos =
    faturasPendentes +
    despesasMes
      .filter((d) => d.situacao === 'prevista' && !d.compraCartaoId)
      .reduce((acc, d) => acc + d.valorCentavos, 0);

  const gastoMercadoCentavos = despesasMes
    .filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID)
    .reduce((acc, d) => acc + d.valorCentavos, 0);

  const gastoCartoesCentavos = entrada.cartoes
    .filter((c) => !c.arquivado)
    .reduce(
      (acc, cartao) =>
        acc +
        calcularResumoCartao(
          cartao,
          entrada.faturas,
          entrada.parcelasCartao,
          entrada.pagamentosFatura,
          competencia
        ).faturaAtualCentavos,
      0
    );

  const aportesMesCentavos = aportesMes.reduce((acc, a) => acc + a.valorCentavos, 0);
  const resgatesMesCentavos = resgatesMes.reduce(
    (acc, r) => acc + (r.valorLiquidoCentavos ?? r.valorBrutoCentavos),
    0
  );

  const transferenciasEmergenciaCentavos = movimentacaoCaixaEmergencia(
    entrada.emergencias ?? [],
    competencia + '-01',
    referenciaCompetencia(competencia, '9999-12-31')
  ).liquido;
  const mapaCat = new Map(entrada.categorias.map((c) => [c.id, c.nome]));
  const somaPorCat = new Map<string, number>();
  for (const d of despesasMes) {
    somaPorCat.set(d.categoriaId, (somaPorCat.get(d.categoriaId) ?? 0) + d.valorCentavos);
  }
  const totalCategorias = [...somaPorCat.values()].reduce((a, b) => a + b, 0);
  const porCategoria: CategoriaFechamento[] = [...somaPorCat.entries()]
    .map(([categoriaId, totalCentavos]) => ({
      categoriaId,
      nome: mapaCat.get(categoriaId) ?? 'Outros',
      totalCentavos,
      percentual:
        totalCategorias > 0 ? Math.round((totalCentavos / totalCategorias) * 100) : 0,
    }))
    .sort((a, b) => b.totalCentavos - a.totalCentavos);

  let variacaoDespesasMesAnteriorCentavos: Centavos | null = null;
  let variacaoReceitasMesAnteriorCentavos: Centavos | null = null;
  if (competenciaAnterior) {
    const despAnt = entrada.despesas
      .filter(
        (d) =>
          d.competencia === competenciaAnterior &&
          d.situacao === 'realizada' &&
          !d.compraCartaoId
      )
      .reduce((acc, d) => acc + d.valorCentavos, 0);
    const pgAnt = entrada.pagamentosFatura
      .filter((p) => p.dataPagamento.startsWith(competenciaAnterior))
      .reduce((acc, p) => acc + p.valorCentavos, 0);
    const recAnt = entrada.receitas
      .filter((r) => r.competencia === competenciaAnterior && r.situacao === 'recebida')
      .reduce((acc, r) => acc + r.valorCentavos, 0);

    variacaoDespesasMesAnteriorCentavos = saidasCaixaMes - (despAnt + pgAnt);
    variacaoReceitasMesAnteriorCentavos = resumoRec.totalRecebidoCentavos - recAnt;
  }

  return {
    competencia,
    competenciaAnterior,
    receitasRecebidasCentavos: resumoRec.totalRecebidoCentavos,
    receitasPrevistasCentavos: resumoRec.totalPendenteCentavos,
    despesasPagasCentavos: saidasCaixaMes,
    compromissosPendentesCentavos,
    gastoMercadoCentavos,
    gastoCartoesCentavos,
    reservaObrigatoriaCentavos: resumoRec.reservaObrigatoriaTotalCentavos,
    aportesMesCentavos,
    resgatesMesCentavos,
    transferenciasEmergenciaCentavos,
    reservaPendenteCentavos: resumoRec.reservaPendenteCentavos,
    resultadoCaixaMesCentavos:
      resumoRec.totalRecebidoCentavos -
      saidasCaixaMes -
      aportesMesCentavos +
      resgatesMesCentavos +
      transferenciasEmergenciaCentavos,
    variacaoDespesasMesAnteriorCentavos,
    variacaoReceitasMesAnteriorCentavos,
    porCategoria,
  };
}

interface StatusLembreteBackup {
  exibir: boolean;
  diasDesdeUltimo: number | null;
  intervaloDias: number;
}

/** Verifica se o lembrete periódico de backup (padrão 30 dias) deve ser exibido. */
export function verificarLembreteBackup(
  ultimoBackupSolicitadoEm: string | undefined,
  intervaloDias: number = 30,
  totalRegistrosUsuario: number = 0,
  agoraMs: number = Date.now()
): StatusLembreteBackup {
  if (intervaloDias <= 0 || totalRegistrosUsuario <= 0) {
    return { exibir: false, diasDesdeUltimo: null, intervaloDias };
  }
  if (!ultimoBackupSolicitadoEm) {
    return { exibir: true, diasDesdeUltimo: null, intervaloDias };
  }
  const ultimoMs = Date.parse(ultimoBackupSolicitadoEm);
  if (!Number.isFinite(ultimoMs)) {
    return { exibir: true, diasDesdeUltimo: null, intervaloDias };
  }
  const dias = Math.max(0, Math.floor((agoraMs - ultimoMs) / (1000 * 60 * 60 * 24)));
  return {
    exibir: dias >= intervaloDias,
    diasDesdeUltimo: dias,
    intervaloDias,
  };
}
