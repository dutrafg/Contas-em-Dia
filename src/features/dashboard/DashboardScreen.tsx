import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  ArrowUpRight,
  CreditCard,
  PiggyBank,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { calcularResumoCartao } from '@/domain/finance/cartoes';
import {
  COMPETENCIA_INICIAL_2027,
  formatarCompetenciaBR,
  formatarDataBR,
  referenciaCompetencia,
  diaDecorridoCompetencia,
} from '@/domain/finance/date';
import { montarAgendaMensal } from '@/domain/finance/estatisticas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { avaliarLimite } from '@/domain/finance/limites';
import { verificarLembreteBackup } from '@/domain/finance/fechamentoMensal';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { formatarMoedaBRL } from '@/domain/finance/money';
import { calcularProjecaoMensal } from '@/domain/finance/projecoes';
import { calcularSaldoAte, calcularCompromissosAte } from '@/domain/finance/saldo';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import { useToast } from '@/components/ui/useToast';
import { atualizarDespesa } from '@/data/repositories/despesaRepository';
import { confirmarRecebimentoReceita } from '@/data/repositories/receitaRepository';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

export function DashboardScreen() {
  const { competencia, irParaCompetenciaInicial, configuracao, setDestino, abrirLancamentoRapido } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const dataRef = referenciaCompetencia(competencia);
  const diaRef = diaDecorridoCompetencia(competencia, dataRef);

  const resumo = useMemo(() => {
    const receitasMes = dados.receitas
      .filter((r) => r.competencia === competencia)
      .map((r) =>
        r.situacao === 'recebida' && (r.dataRecebimento ?? r.dataPrevista) > dataRef
          ? { ...r, situacao: 'prevista' as const }
          : r
      );
    const despesasMes = dados.despesas.filter((d) => d.competencia === competencia);
    const reservasMes = dados.reservas.filter((r) =>
      receitasMes.some((rec) => rec.id === r.receitaId && rec.situacao === 'recebida')
    );
    const aportesMes = dados.aportes.filter(
      (a) => a.competencia === competencia && a.data <= dataRef
    );

    const rec = resumirReceitasCompetencia(receitasMes, reservasMes, aportesMes);
    const despesasRealizadas = despesasMes.filter(
      (d) => d.situacao === 'realizada' && d.data <= dataRef && !d.compraCartaoId
    );
    const pagamentosMes = dados.pagamentosFatura.filter(
      (p) => p.dataPagamento.startsWith(competencia) && p.dataPagamento <= dataRef
    );

    const despesasRealizadasCentavos =
      despesasRealizadas.reduce((acc, d) => acc + d.valorCentavos, 0) +
      pagamentosMes.reduce((s, p) => s + p.valorCentavos, 0);
    const compromissosPendentesCentavos = calcularCompromissosAte(
      dados,
      competencia,
      dataRef
    ).totalCentavos;

    const {
      saldoLivreCentavos: saldoAntesCompromissos,
      saldoEfetivoCentavos,
      reservaPendenteCentavos,
    } = calcularSaldoAte(dados, dataRef);

    const saldoLivreCentavos = saldoAntesCompromissos - compromissosPendentesCentavos;
    const patrimonioAcumuladoCentavos = dados.investimentos.reduce((acc, inv) => {
      const pos = calcularPosicaoCdb(
        inv,
        dados.aportes,
        dados.resgates,
        {
          taxaCdiAnualConstante: configuracao?.taxaCdiAnualManual,
          serieHistoricaCdi: configuracao?.serieHistoricaCdi,
        },
        dataRef
      );
      return acc + pos.patrimonioConsideradoCentavos;
    }, 0);

    const limiteMercado =
      dados.orcamentos.find(
        (o) => o.competencia === competencia && o.escopo === 'mercado'
      )?.limiteCentavos ?? 0;

    const mercado = calcularAnaliseMercado(
      despesasMes.filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID),
      limiteMercado,
      competencia,
      diaRef
    );

    const cartoesAtivos = dados.cartoes.filter((c) => !c.arquivado);
    const comprasHistoricas = new Set(
      dados.comprasCartao.filter((c) => c.dataCompra <= dataRef).map((c) => c.id)
    );
    const parcelasHistoricas = dados.parcelasCartao.filter((p) =>
      comprasHistoricas.has(p.compraCartaoId)
    );
    const pagamentosHistoricos = dados.pagamentosFatura.filter(
      (p) => p.dataPagamento <= dataRef
    );
    const gastoCartoesMes = cartoesAtivos.reduce((acc, c) => {
      const r = calcularResumoCartao(
        c,
        dados.faturas,
        parcelasHistoricas,
        pagamentosHistoricos,
        competencia
      );
      return acc + r.faturaAtualCentavos;
    }, 0);
    const orcamentoGlobalCartoes = dados.orcamentos.find(
      (o) => o.competencia === competencia && o.escopo === 'cartoes_total'
    )?.limiteCentavos;
    const limitePessoalCartoes =
      orcamentoGlobalCartoes ??
      cartoesAtivos.reduce((acc, c) => acc + c.limitePessoalCentavos, 0);
    const usandoTetoGlobalCartoes = orcamentoGlobalCartoes !== undefined;
    const avaliacaoCartoes = avaliarLimite(gastoCartoesMes, limitePessoalCartoes);

    const projecao = calcularProjecaoMensal({
      competencia,
      diaReferencia: diaRef,
      receitasConfirmadasCentavos: rec.totalRecebidoCentavos,
      receitasPrevistasPendentesCentavos: rec.totalPendenteCentavos,
      reservasObrigatoriasCentavos: rec.reservaObrigatoriaTotalCentavos,
      despesasRealizadasCentavos,
      despesasPrevistasPendentesCentavos: compromissosPendentesCentavos,
      quantidadeDespesasRealizadas: despesasRealizadas.length + pagamentosMes.length,
      saldoLivreAtualCentavos: saldoAntesCompromissos,
      reservasPrevistasCentavos: receitasMes
        .filter((r) => r.situacao === 'prevista')
        .reduce(
          (s, r) => s + Math.round((r.valorCentavos * r.percentualReservaAplicado) / 100),
          0
        ),
    });

    const proximasContas = montarAgendaMensal(
      competencia,
      dataRef,
      dados.receitas,
      dados.despesas,
      dados.faturas,
      dados.parcelasCartao,
      dados.pagamentosFatura
    )
      .filter((item) => item.status === 'pendente' || item.status === 'atrasado')
      .slice(0, 4);

    const alertas: string[] = [];
    if (
      mercado.avaliacao.estado === 'proximo' ||
      mercado.avaliacao.estado === 'atingido' ||
      mercado.avaliacao.estado === 'excedido'
    ) {
      alertas.push(
        `Mercado: ${mercado.avaliacao.rotulo} (${mercado.avaliacao.percentual}%).`
      );
    }
    if (
      avaliacaoCartoes.estado === 'proximo' ||
      avaliacaoCartoes.estado === 'atingido' ||
      avaliacaoCartoes.estado === 'excedido'
    ) {
      alertas.push(
        `Cartões: ${avaliacaoCartoes.rotulo} (${avaliacaoCartoes.percentual}% do limite pessoal).`
      );
    }
    if (rec.reservaPendenteCentavos > 0) {
      alertas.push(
        `Reserva pendente de aporte: ${formatarMoedaBRL(rec.reservaPendenteCentavos)}.`
      );
    }

    return {
      rec,
      despesasRealizadasCentavos,
      compromissosPendentesCentavos,
      saldoLivreCentavos,
      saldoEfetivoCentavos,
      reservaPendenteCentavos,
      patrimonioAcumuladoCentavos,
      mercado,
      avaliacaoCartoes,
      usandoTetoGlobalCartoes,
      projecao,
      proximasContas,
      alertas,
    };
  }, [dados, competencia, configuracao, dataRef, diaRef]);

  const lembreteBackup = useMemo(
    () =>
      verificarLembreteBackup(
        configuracao?.ultimoBackupSolicitadoEm,
        configuracao?.lembreteBackupDias ?? 30,
        dados.despesas.length + dados.receitas.length
      ),
    [
      configuracao?.ultimoBackupSolicitadoEm,
      configuracao?.lembreteBackupDias,
      dados.despesas.length,
      dados.receitas.length,
    ]
  );

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-secondary">
          Acompanhamento desde{' '}
          <strong className="font-medium text-ink-primary">
            {configuracao
              ? formatarDataBR(configuracao.dataInicioAcompanhamento)
              : '01/01/2027'}
          </strong>
          .
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {competencia !== COMPETENCIA_INICIAL_2027 && (
            <Button size="sm" variant="secondary" onClick={irParaCompetenciaInicial}>
              Voltar para Jan/2027
            </Button>
          )}
          <Button onClick={() => abrirLancamentoRapido('despesa')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo lançamento
          </Button>
        </div>
      </div>

      {/* Alertas relevantes */}
      {configuracao?.alertasAtivos && resumo.alertas.length > 0 && (
        <Card className="border-semantic-warning/40 bg-semantic-warning/5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-semantic-warning"
              aria-hidden="true"
            />
            <ul className="space-y-1 text-xs font-medium text-ink-primary">
              {resumo.alertas.map((alerta) => (
                <li key={alerta}>{alerta}</li>
              ))}
            </ul>
          </div>
        </Card>
      )}

      {/* Estado vazio guiado em 3 passos (R42) */}
      {dados.despesas.length === 0 && dados.receitas.length === 0 && (
        <Card className="border-accent/25 bg-accent/5">
          <h2 className="text-sm font-semibold text-ink-primary">
            Comece seu controle de 2027 em 3 passos simples
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Tudo fica salvo no seu dispositivo e funciona offline.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => abrirLancamentoRapido('receita')}
            >
              1. Lançar receita
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => abrirLancamentoRapido('despesa')}
            >
              2. Registrar gasto
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDestino('registros')}
            >
              3. Definir limite de mercado
            </Button>
          </div>
        </Card>
      )}

      {/* Destaque: Saldo livre para gastar */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              Saldo livre para gastar
            </p>
            <p
              className={`tabular-money mt-1 text-2xl font-semibold tracking-tight sm:text-4xl ${
                resumo.saldoLivreCentavos < 0
                  ? 'text-semantic-danger'
                  : 'text-ink-primary'
              }`}
            >
              {formatarMoedaBRL(resumo.saldoLivreCentavos)}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Em caixa: {formatarMoedaBRL(resumo.saldoEfetivoCentavos)} ·{' '}
              {formatarCompetenciaBR(competencia)} · Saldo projetado:{' '}
              <span className="tabular-money font-medium text-ink-primary">
                {formatarMoedaBRL(resumo.projecao.saldoProjetadoCentavos)}
              </span>
            </p>
            <p className="text-xs text-ink-muted">
              {resumo.projecao.confiavel
                ? 'Projeção linear, limitada pelos compromissos conhecidos.'
                : resumo.projecao.motivoBaixaConfianca}
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
        </div>
      </Card>

      {/* Limites prioritários: Mercado e Cartões */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-4">
        <Card className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink-primary">
                Limite de mercado
              </h2>
            </div>
            <Badge tone={resumo.mercado.avaliacao.tom}>
              {resumo.mercado.avaliacao.rotulo}
            </Badge>
          </div>
          <div className="flex justify-between text-xs text-ink-secondary">
            <span className="tabular-money">
              {formatarMoedaBRL(resumo.mercado.avaliacao.gastoCentavos)} gastos
            </span>
            <span className="tabular-money">
              Limite: {formatarMoedaBRL(resumo.mercado.avaliacao.limiteCentavos)}
            </span>
          </div>
          <ProgressBar
            percentual={resumo.mercado.avaliacao.percentual}
            tone={resumo.mercado.avaliacao.tom}
            rotuloAcessivel="Limite mensal de mercado"
          />
          {resumo.mercado.avaliacao.limiteCentavos === 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs text-ink-muted">Limite ainda não definido.</span>
              <Button size="sm" variant="ghost" onClick={() => setDestino('registros')}>
                Definir limite
              </Button>
            </div>
          )}
          {resumo.mercado.avaliacao.limiteCentavos > 0 && (
            <p className="text-xs text-ink-muted tabular-money">
              {resumo.mercado.avaliacao.restanteCentavos >= 0
                ? `Restam ${formatarMoedaBRL(resumo.mercado.avaliacao.restanteCentavos)} (${resumo.mercado.avaliacao.percentual}%)`
                : `Excedido em ${formatarMoedaBRL(Math.abs(resumo.mercado.avaliacao.restanteCentavos))} (${resumo.mercado.avaliacao.percentual}%)`}
            </p>
          )}
        </Card>

        <Card className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink-primary">
                Limite pessoal de cartões
              </h2>
            </div>
            <Badge tone={resumo.avaliacaoCartoes.tom}>
              {resumo.avaliacaoCartoes.rotulo}
            </Badge>
          </div>
          <div className="flex justify-between text-xs text-ink-secondary">
            <span className="tabular-money">
              {formatarMoedaBRL(resumo.avaliacaoCartoes.gastoCentavos)} na fatura
            </span>
            <span className="tabular-money">
              Limite: {formatarMoedaBRL(resumo.avaliacaoCartoes.limiteCentavos)}
            </span>
          </div>
          <ProgressBar
            percentual={resumo.avaliacaoCartoes.percentual}
            tone={resumo.avaliacaoCartoes.tom}
            rotuloAcessivel="Limite pessoal dos cartões"
          />
          {resumo.avaliacaoCartoes.limiteCentavos === 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs text-ink-muted">Defina um teto mensal para seus cartões.</span>
              <Button size="sm" variant="ghost" onClick={() => setDestino('cartoes')}>
                Definir limite
              </Button>
            </div>
          )}
          {resumo.avaliacaoCartoes.limiteCentavos > 0 && (
            <p className="text-xs text-ink-muted tabular-money">
              {resumo.avaliacaoCartoes.restanteCentavos >= 0
                ? `Restam ${formatarMoedaBRL(resumo.avaliacaoCartoes.restanteCentavos)} (${resumo.avaliacaoCartoes.percentual}%)`
                : `Excedido em ${formatarMoedaBRL(Math.abs(resumo.avaliacaoCartoes.restanteCentavos))} (${resumo.avaliacaoCartoes.percentual}%)`}
              {' · '}
              {resumo.usandoTetoGlobalCartoes ? 'Teto global do mês' : 'Soma dos limites pessoais'}
            </p>
          )}
        </Card>
      </div>

      {/* Indicadores clicáveis */}
      <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setDestino('registros')}
          className="text-left"
        >
          <Card className="h-full transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Receitas recebidas
              </span>
              <ArrowDownLeft
                className="h-4 w-4 text-semantic-positive"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-money mt-2 text-lg sm:text-2xl font-semibold text-ink-primary">
              {formatarMoedaBRL(resumo.rec.totalRecebidoCentavos)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Previsto pendente: {formatarMoedaBRL(resumo.rec.totalPendenteCentavos)}
            </p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setDestino('registros')}
          className="text-left"
        >
          <Card className="h-full transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Gastos pagos
              </span>
              <ArrowUpRight className="h-4 w-4 text-semantic-danger" aria-hidden="true" />
            </div>
            <p className="tabular-money mt-2 text-lg sm:text-2xl font-semibold text-ink-primary">
              {formatarMoedaBRL(resumo.despesasRealizadasCentavos)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              A pagar:{' '}
              {formatarMoedaBRL(resumo.compromissosPendentesCentavos)}
            </p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setDestino('investimentos')}
          className="text-left"
        >
          <Card className="h-full transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Reserva pendente
              </span>
              <PiggyBank className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="tabular-money mt-2 text-lg sm:text-2xl font-semibold text-ink-primary">
              {formatarMoedaBRL(resumo.reservaPendenteCentavos)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Aportado: {formatarMoedaBRL(resumo.rec.aportesRealizadosCentavos)} ·
              Pendente: {formatarMoedaBRL(resumo.reservaPendenteCentavos)}
            </p>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setDestino('investimentos')}
          className="text-left"
        >
          <Card className="h-full transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Patrimônio acumulado
              </span>
              <ShieldCheck
                className="h-4 w-4 text-semantic-positive"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-money mt-2 text-lg sm:text-2xl font-semibold text-ink-primary">
              {formatarMoedaBRL(resumo.patrimonioAcumuladoCentavos)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {configuracao?.instituicaoCdbPadrao ?? 'Banco Inter'} · Edição 2027
            </p>
          </Card>
        </button>
      </div>

      {/* Lembrete periódico de backup (R47) */}
      {lembreteBackup.exibir && (
        <Card className="border-line-strong bg-surface-primary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-ink-primary">
                Lembrete de backup local
              </p>
              <p className="text-xs text-ink-secondary">
                {lembreteBackup.diasDesdeUltimo === null
                  ? 'Seus dados ficam apenas neste dispositivo. Exporte um backup JSON periodicamente.'
                  : `Última exportação solicitada há ${lembreteBackup.diasDesdeUltimo} dias (lembrete a cada ${lembreteBackup.intervaloDias} dias).`}
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDestino('configuracoes')}
            >
              Exportar backup
            </Button>
          </div>
        </Card>
      )}

      {/* Próximas contas */}
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-primary">Próximas contas</h2>
          <Button size="sm" variant="ghost" onClick={() => setDestino('estatistica')}>
            Ver agenda completa
          </Button>
        </div>
        {resumo.proximasContas.length === 0 ? (
          <p className="mt-2 text-xs text-ink-muted">
            Nenhuma conta pendente ou atrasada nesta competência.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line-subtle">
            {resumo.proximasContas.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 py-2 text-sm"
              >
                <div>
                  <p className="font-medium text-ink-primary">{item.titulo}</p>
                  <p className="text-xs text-ink-muted">{formatarDataBR(item.data)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular-money font-semibold text-ink-primary">
                    {formatarMoedaBRL(item.valorCentavos)}
                  </span>
                  {item.tipo === 'despesa' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const desp = dados.despesas.find(
                          (d) => `ag-desp-${d.id}` === item.id || d.id === item.id
                        );
                        if (!desp) return;
                        try {
                          await atualizarDespesa({ ...desp, situacao: 'realizada' });
                          notificar('Pagamento confirmado.', 'success');
                        } catch (err: unknown) {
                          notificar(
                            err instanceof Error ? err.message : 'Erro ao confirmar pagamento.',
                            'error'
                          );
                        }
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Pagar
                    </Button>
                  )}
                  {item.tipo === 'receita' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const rec = dados.receitas.find(
                          (r) => `ag-rec-${r.id}` === item.id || r.id === item.id
                        );
                        if (!rec) return;
                        try {
                          await confirmarRecebimentoReceita(rec.id, rec.dataPrevista);
                          notificar('Recebimento confirmado.', 'success');
                        } catch (err: unknown) {
                          notificar(
                            err instanceof Error ? err.message : 'Erro ao confirmar recebimento.',
                            'error'
                          );
                        }
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Receber
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
