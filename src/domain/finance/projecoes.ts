import { obterDiasNoMes } from '@/domain/finance/mercado';
import type { Centavos, CompetenciaMensal } from '@/domain/types/finance';

interface EntradaProjecaoMensal {
  competencia: CompetenciaMensal;
  diaReferencia: number;
  receitasConfirmadasCentavos: Centavos;
  receitasPrevistasPendentesCentavos: Centavos;
  reservasObrigatoriasCentavos: Centavos;
  despesasRealizadasCentavos: Centavos;
  despesasPrevistasPendentesCentavos: Centavos;
  /** Somente gastos variáveis pagos fora do cartão são extrapolados. */
  despesasVariaveisRealizadasCentavos: Centavos;
  quantidadeDespesasVariaveisRealizadas: number;
  despesasVariaveisPrevistasCentavos: Centavos;
  limiteTotalMensalCentavos?: Centavos;
  saldoLivreAtualCentavos?: Centavos;
  reservasPrevistasCentavos?: Centavos;
}

interface ResultadoProjecaoMensal {
  confiavel: boolean;
  motivoBaixaConfianca?: string;
  ritmoMedioDiarioCentavos: Centavos;
  projecaoFechamentoDespesasCentavos: Centavos | null;
  possivelExcessoOrcamentoCentavos: Centavos;
  saldoRestantePorDiaCentavos: Centavos;
  saldoProjetadoCentavos: Centavos;
}

/**
 * Motor transparente e auditável de projeções mensais (sem IA).
 * Diferencia valores confirmados de estimativas e evita previsões distorcidas nos primeiros dias.
 */
export function calcularProjecaoMensal(
  entrada: EntradaProjecaoMensal
): ResultadoProjecaoMensal {
  const diasNoMes = obterDiasNoMes(entrada.competencia);
  const diaSeguro = Math.max(1, Math.min(entrada.diaReferencia, diasNoMes));
  const diasRestantes = Math.max(1, diasNoMes - diaSeguro + 1);

  const ritmoMedioDiarioCentavos = Math.round(
    entrada.despesasVariaveisRealizadasCentavos / diaSeguro
  );

  const confiavel = diaSeguro >= 5 && entrada.quantidadeDespesasVariaveisRealizadas >= 2;
  const motivoBaixaConfianca = confiavel
    ? undefined
    : 'Aguardando ao menos 5 dias no mês e 2 despesas variáveis pagas. Por enquanto, só compromissos registrados.';

  // O ritmo variável estima somente o gasto adicional ainda não registrado.
  // Fixas, faturas e previsões conhecidas entram uma vez; não se extrapola pagamento de fatura.
  const adicionalVariavel = confiavel
    ? Math.max(
        0,
        Math.round(
          (entrada.despesasVariaveisRealizadasCentavos / diaSeguro) *
            (diasNoMes - diaSeguro)
        ) - entrada.despesasVariaveisPrevistasCentavos
      )
    : 0;
  const despesasBaseProjetadas =
    entrada.despesasRealizadasCentavos +
    entrada.despesasPrevistasPendentesCentavos +
    adicionalVariavel;
  const projecaoFechamentoDespesasCentavos = confiavel ? despesasBaseProjetadas : null;
  const totalReceitasConsideradas =
    entrada.receitasConfirmadasCentavos + entrada.receitasPrevistasPendentesCentavos;

  const saldoProjetadoCentavos =
    entrada.saldoLivreAtualCentavos !== undefined
      ? entrada.saldoLivreAtualCentavos +
        entrada.receitasPrevistasPendentesCentavos -
        (entrada.reservasPrevistasCentavos ?? 0) -
        (despesasBaseProjetadas - entrada.despesasRealizadasCentavos)
      : totalReceitasConsideradas -
        entrada.reservasObrigatoriasCentavos -
        despesasBaseProjetadas;

  const saldoLivreAtual =
    entrada.saldoLivreAtualCentavos ??
    entrada.receitasConfirmadasCentavos -
      entrada.reservasObrigatoriasCentavos -
      entrada.despesasRealizadasCentavos;
  const saldoRestantePorDiaCentavos = Math.floor(saldoLivreAtual / diasRestantes);

  const limite = entrada.limiteTotalMensalCentavos ?? 0;
  const possivelExcessoOrcamentoCentavos =
    limite > 0 && projecaoFechamentoDespesasCentavos !== null
      ? Math.max(0, projecaoFechamentoDespesasCentavos - limite)
      : 0;

  return {
    confiavel,
    motivoBaixaConfianca,
    ritmoMedioDiarioCentavos,
    projecaoFechamentoDespesasCentavos,
    possivelExcessoOrcamentoCentavos,
    saldoRestantePorDiaCentavos,
    saldoProjetadoCentavos,
  };
}

import { calcularCompromissosAte, calcularSaldoAte } from './saldo';
import { calcularPercentualCentavos } from './money';
import { diaDecorridoCompetencia } from './date';
import type { DataISO } from '@/domain/types/finance';

/** Previsão apenas com obrigações e recebimentos registrados; nenhuma receita inventada. */
export function calcularHorizonteFinanceiro(
  base: Parameters<typeof calcularCompromissosAte>[0],
  competencia: CompetenciaMensal,
  ref: DataISO
) {
  const saldo = calcularSaldoAte(base, ref);
  const fim = `${competencia}-${String(obterDiasNoMes(competencia)).padStart(2, '0')}`;
  const pendentes = base.receitas.filter(
    (r) => r.situacao === 'prevista' || (r.dataRecebimento ?? r.dataPrevista) > ref
  );
  const receitasMes = pendentes.filter(
    (r) => (r.dataRecebimento ?? r.dataPrevista) <= fim && r.competencia === competencia
  );
  const entradaPrevista = receitasMes.reduce((s, r) => s + r.valorCentavos, 0);
  const reservaPrevista = receitasMes.reduce(
    (s, r) =>
      s + calcularPercentualCentavos(r.valorCentavos, r.percentualReservaAplicado),
    0
  );
  const compromissos = calcularCompromissosAte(base, competencia, ref).totalCentavos;
  // Mesma previsão usada no painel inicial e na agenda; compromissos atrasados não se repetem.
  const despesasMes = base.despesas.filter(
    (d) => d.competencia === competencia && !d.compraCartaoId
  );
  const realizadas = despesasMes.filter(
    (d) => d.situacao === 'realizada' && d.data <= ref
  );
  const variaveis = realizadas.filter((d) => d.tipo === 'variavel');
  const soma = (lista: typeof despesasMes) =>
    lista.reduce((s, d) => s + d.valorCentavos, 0);
  const projecao = calcularProjecaoMensal({
    competencia,
    diaReferencia: diaDecorridoCompetencia(competencia, ref),
    receitasConfirmadasCentavos: 0, // Caixa acumulado informado abaixo, sem somar novamente.
    receitasPrevistasPendentesCentavos: entradaPrevista,
    reservasObrigatoriasCentavos: 0,
    despesasRealizadasCentavos:
      soma(realizadas) +
      base.pagamentosFatura
        .filter((p) => p.dataPagamento <= ref && p.dataPagamento.startsWith(competencia))
        .reduce((s, p) => s + p.valorCentavos, 0),
    despesasPrevistasPendentesCentavos: compromissos,
    despesasVariaveisRealizadasCentavos: soma(variaveis),
    quantidadeDespesasVariaveisRealizadas: variaveis.length,
    despesasVariaveisPrevistasCentavos: soma(
      despesasMes.filter(
        (d) => d.tipo === 'variavel' && (d.situacao === 'prevista' || d.data > ref)
      )
    ),
    saldoLivreAtualCentavos: saldo.saldoLivreCentavos,
    reservasPrevistasCentavos: reservaPrevista,
  });
  const proximo =
    pendentes
      .map((r) => r.dataRecebimento ?? r.dataPrevista)
      .filter((d) => d >= ref && d >= '2027-01-01')
      .sort()[0] ?? null;
  // Conservador: vencimentos no próprio dia da receita também consomem caixa antes do recebimento.
  const ateProximo = proximo
    ? calcularCompromissosAte(
        {
          ...base,
          despesas: base.despesas.filter((d) => d.data <= proximo),
          faturas: base.faturas.filter((f) => f.dataVencimento <= proximo),
        },
        proximo.slice(0, 7),
        ref
      ).totalCentavos
    : null;
  return {
    saldoAtual: saldo.saldoEfetivoCentavos,
    saldoAntesCompromissos: saldo.saldoLivreCentavos,
    reservaPendente: saldo.reservaPendenteCentavos,
    compromissos,
    entradaPrevista,
    reservaPrevista,
    projecao,
    saldoProjetado: projecao.saldoProjetadoCentavos,
    proximo,
    disponivelAteProximo:
      ateProximo === null ? null : saldo.saldoLivreCentavos - ateProximo,
  };
}
