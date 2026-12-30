import { useMemo } from 'react';
import { movimentacoesRecentes } from '@/domain/finance/visualizacao';
import { montarAlertasFinanceiros } from '@/domain/finance/alertas';
import { resumirEmergencias } from '@/domain/finance/emergencia';
import { resumirOrcamentos, limiteCategoria } from '@/domain/finance/orcamentos';
import { calcularMetaInvestimento } from '@/domain/finance/metas';
import { MetaInvestimentoCard } from '@/features/investimentos/MetaInvestimentoCard';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  ChevronRight,
  PiggyBank,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { calcularResumoCartao, parcelasAteReferencia } from '@/domain/finance/cartoes';
import {
  COMPETENCIA_INICIAL_2027,
  formatarDataBR,
  referenciaCompetencia,
  diaDecorridoCompetencia,
  hojeCivil,
} from '@/domain/finance/date';
import { montarAgendaMensal } from '@/domain/finance/estatisticas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { avaliarLimite } from '@/domain/finance/limites';
import { verificarLembreteBackup } from '@/domain/finance/fechamentoMensal';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { calcularHorizonteFinanceiro } from '@/domain/finance/projecoes';
import { calcularSaldoAte, calcularCompromissosAte } from '@/domain/finance/saldo';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

export function DashboardScreen() {
  const {
    competencia,
    irParaCompetenciaInicial,
    configuracao,
    setDestino,
    setAbaRegistros,
    setAbaEstatistica,
    ocultarValores,
    abrirLancamentoRapido,
  } = useApp();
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

    const limiteMercado = limiteCategoria(
      dados.orcamentos,
      competencia,
      CATEGORIA_MERCADO_ID
    );

    const mercado = calcularAnaliseMercado(
      despesasMes.filter((d) => d.categoriaId === CATEGORIA_MERCADO_ID),
      limiteMercado,
      competencia,
      diaRef
    );

    const cartoesAtivos = dados.cartoes.filter((c) => !c.arquivado);
    const parcelasHistoricas = parcelasAteReferencia(
      dados.parcelasCartao,
      dados.comprasCartao,
      dataRef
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

    const horizonte = calcularHorizonteFinanceiro(dados, competencia, dataRef);
    const projecao = horizonte.projecao;

    const agenda = montarAgendaMensal(
      competencia,
      dataRef,
      dados.receitas,
      dados.despesas,
      dados.faturas,
      dados.parcelasCartao,
      dados.pagamentosFatura,
      dados.comprasCartao
    );
    const proximasContas = agenda
      .filter(
        (item) =>
          item.tipo !== 'receita' && ['pendente', 'atrasado'].includes(item.status)
      )
      .slice(0, 4);
    const meta = calcularMetaInvestimento(
      dados.receitas,
      dados.aportes,
      competencia,
      dataRef
    );
    const alertas = montarAlertasFinanceiros({
      mercado: mercado.avaliacao,
      cartoes: avaliacaoCartoes,
      categorias: resumirOrcamentos(
        dados.categorias,
        dados.despesas,
        dados.orcamentos,
        competencia,
        dataRef
      ),
      horizonte,
      meta,
      agenda,
      ref: dataRef,
      encerrado: competencia < hojeCivil().slice(0, 7),
      reposicao: resumirEmergencias(
        dados.emergencias.filter((e) => e.dataRetirada <= dataRef),
        competencia
      ).valorPendenteReposicaoCentavos,
    }).filter((a) => a.id !== 'investimento');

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
      meta,
    };
  }, [dados, competencia, configuracao, dataRef, diaRef]);

  const recentes = useMemo(
    () => movimentacoesRecentes(dados.receitas, dados.despesas, competencia, dataRef),
    [dados.receitas, dados.despesas, competencia, dataRef]
  );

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
    <div className="ced-dashboard space-y-4 sm:space-y-5">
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

        {competencia !== COMPETENCIA_INICIAL_2027 && (
          <Button size="sm" variant="secondary" onClick={irParaCompetenciaInicial}>
            Voltar para Jan/2027
          </Button>
        )}
      </div>

      {/* Destaque: Saldo livre para gastar */}
      <div className="ced-summary-grid grid gap-4 lg:grid-cols-2">
        <Card className="ced-hero p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink-muted">
                Saldo livre para gastar
              </p>
              <p
                className={`tabular-money mt-1 text-[32px] font-semibold tracking-tight ${
                  resumo.saldoLivreCentavos < 0
                    ? 'text-semantic-danger'
                    : 'text-ink-primary'
                }`}
              >
                {formatarMoedaBRL(resumo.saldoLivreCentavos)}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Em caixa: {formatarMoedaBRL(resumo.saldoEfetivoCentavos)}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Projeção para o fim do mês:{' '}
                <span className="tabular-money font-medium text-ink-primary">
                  {formatarMoedaBRL(resumo.projecao.saldoProjetadoCentavos)}
                </span>
              </p>
              <p className="text-xs text-ink-muted">
                {resumo.projecao.confiavel
                  ? 'Estimativa: contas conhecidas e ritmo dos gastos variáveis pagos.'
                  : resumo.projecao.motivoBaixaConfianca}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          {/* Fluxo de caixa da competência, sem duplicar compras com as faturas. */}
          <div className="ced-flow mt-3 grid grid-cols-2 border-t border-line-subtle pt-3">
            <button
              type="button"
              className="min-w-0 text-left pr-2"
              onClick={() => {
                setAbaRegistros('receitas');
                setDestino('registros');
              }}
            >
              <span className="flex items-center gap-1 text-xs text-ink-secondary">
                <ArrowDownLeft
                  className="h-4 w-4 text-semantic-positive shrink-0"
                  aria-hidden="true"
                />{' '}
                Receitas recebidas
              </span>
              <strong className="block tabular-money mt-1 text-lg">
                {formatarMoedaBRL(resumo.rec.totalRecebidoCentavos)}
              </strong>
              <span className="block text-xs text-ink-muted">
                Previstas: {formatarMoedaBRL(resumo.rec.totalPendenteCentavos)}
              </span>
            </button>
            <button
              type="button"
              className="min-w-0 text-left border-l border-line-subtle pl-3"
              onClick={() => {
                setAbaRegistros('despesas');
                setDestino('registros');
              }}
            >
              <span className="flex items-center gap-1 text-xs text-ink-secondary">
                <ArrowUpRight
                  className="h-4 w-4 text-semantic-danger shrink-0"
                  aria-hidden="true"
                />{' '}
                Gastos pagos
              </span>
              <strong className="block tabular-money mt-1 text-lg">
                {formatarMoedaBRL(resumo.despesasRealizadasCentavos)}
              </strong>
              <span className="block text-xs text-ink-muted">
                A pagar: {formatarMoedaBRL(resumo.compromissosPendentesCentavos)}
              </span>
            </button>
          </div>
          <button
            type="button"
            className="mt-2 flex w-full items-center justify-between gap-2 border-t border-line-subtle pt-2 text-sm text-left"
            onClick={() => setDestino('investimentos')}
          >
            <span className="flex items-center gap-1 text-xs text-ink-secondary">
              <PiggyBank className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />{' '}
              Reserva pendente total
            </span>
            <strong className="tabular-money">
              {formatarMoedaBRL(resumo.reservaPendenteCentavos)}
            </strong>
          </button>
        </Card>
        {/* Atalhos reutilizam a central única de lançamentos. */}
        <div className="ced-quick">
          <button
            type="button"
            className="ced-shortcut"
            onClick={() => abrirLancamentoRapido('despesa')}
          >
            <span className="ced-quick-icon out">
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </span>
            Despesa
          </button>
          <button
            type="button"
            className="ced-shortcut"
            onClick={() => abrirLancamentoRapido('receita')}
          >
            <span className="ced-quick-icon in">
              <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
            </span>
            Receita
          </button>
          <button
            type="button"
            className="ced-shortcut"
            onClick={() => abrirLancamentoRapido('investir')}
          >
            <span className="ced-quick-icon save">
              <PiggyBank className="h-5 w-5" aria-hidden="true" />
            </span>
            Investir
          </button>
        </div>
        {/* Próximas contas */}
        <Card className="ced-bills">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-primary">Próximas contas</h2>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setAbaEstatistica('agenda');
                setDestino('estatistica');
              }}
            >
              Ver agenda completa
            </Button>
          </div>
          {resumo.proximasContas.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">
              Nenhuma conta pendente ou atrasada neste mês.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line-subtle">
              {resumo.proximasContas.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="ced-bill-row"
                    aria-label={`Abrir na agenda: ${item.titulo}`}
                    onClick={() => {
                      setAbaEstatistica('agenda');
                      setDestino('estatistica');
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-ink-primary">
                        {item.titulo}
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {formatarDataBR(item.data)}
                      </span>
                    </span>
                    <span className="tabular-money font-semibold text-ink-primary shrink-0">
                      {formatarMoedaBRL(item.valorCentavos)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <MetaInvestimentoCard
        meta={resumo.meta}
        patrimonio={resumo.patrimonioAcumuladoCentavos}
        onAbrir={() => setDestino('investimentos')}
      />
      {/* Alertas relevantes */}
      {configuracao?.alertasAtivos && resumo.alertas.length > 0 && (
        <Card
          className={
            resumo.alertas.every((a) => a.tom === 'positive')
              ? 'border-semantic-positive/40'
              : 'border-semantic-warning/40 bg-semantic-warning/5'
          }
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-semantic-warning"
              aria-hidden="true"
            />
            <ul className="space-y-1 text-xs font-medium text-ink-primary">
              {resumo.alertas.map((alerta) => (
                <li
                  key={alerta.id}
                  className={
                    alerta.tom === 'positive'
                      ? 'text-semantic-positive'
                      : alerta.tom === 'danger'
                        ? 'text-semantic-danger'
                        : 'text-ink-primary'
                  }
                >
                  {ocultarValores
                    ? alerta.texto.replace(/R\$\s*[\d.,]+/g, 'R$ ••••')
                    : alerta.texto}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}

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
          {resumo.mercado.avaliacao.limiteCentavos > 0 ||
          resumo.mercado.avaliacao.gastoCentavos > 0 ? (
            <>
              <div className="flex justify-between text-xs text-ink-secondary">
                <span className="tabular-money">
                  {formatarMoedaBRL(resumo.mercado.avaliacao.gastoCentavos)} gastos
                </span>
                <span className="tabular-money">
                  {resumo.mercado.avaliacao.limiteCentavos > 0
                    ? 'Limite: ' +
                      formatarMoedaBRL(resumo.mercado.avaliacao.limiteCentavos)
                    : ''}
                </span>
              </div>
              {resumo.mercado.avaliacao.limiteCentavos > 0 && (
                <ProgressBar
                  percentual={resumo.mercado.avaliacao.percentual}
                  tone={resumo.mercado.avaliacao.tom}
                  rotuloAcessivel="Limite mensal de mercado"
                />
              )}
            </>
          ) : null}
          {resumo.mercado.avaliacao.limiteCentavos === 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setAbaRegistros('mercado');
                  setDestino('registros');
                }}
              >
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
          {resumo.avaliacaoCartoes.limiteCentavos > 0 ||
          resumo.avaliacaoCartoes.gastoCentavos > 0 ? (
            <>
              <div className="flex justify-between text-xs text-ink-secondary">
                <span className="tabular-money">
                  {formatarMoedaBRL(resumo.avaliacaoCartoes.gastoCentavos)} na fatura
                </span>
                <span className="tabular-money">
                  {resumo.avaliacaoCartoes.limiteCentavos > 0
                    ? 'Limite: ' +
                      formatarMoedaBRL(resumo.avaliacaoCartoes.limiteCentavos)
                    : ''}
                </span>
              </div>
              {resumo.avaliacaoCartoes.limiteCentavos > 0 && (
                <ProgressBar
                  percentual={resumo.avaliacaoCartoes.percentual}
                  tone={resumo.avaliacaoCartoes.tom}
                  rotuloAcessivel="Limite pessoal dos cartões"
                />
              )}
            </>
          ) : null}
          {resumo.avaliacaoCartoes.limiteCentavos === 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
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
              {resumo.usandoTetoGlobalCartoes
                ? 'Teto global do mês'
                : 'Soma dos limites pessoais'}
            </p>
          )}
        </Card>
      </div>

      {dados.despesas.length === 0 && dados.receitas.length === 0 && (
        <p className="text-xs text-ink-muted">
          Comece seu controle de 2027 com Novo lançamento (+). Os registros ficam no
          dispositivo, inclusive offline.
        </p>
      )}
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

      <Card className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Movimentações recentes</h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setAbaRegistros('despesas');
              setDestino('registros');
            }}
          >
            Ver movimentações
          </Button>
        </div>
        {recentes.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Nenhuma movimentação realizada até a data de referência.
          </p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {recentes.map((item) => (
              <li key={item.tipo + item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setAbaRegistros(item.tipo);
                    setDestino('registros');
                  }}
                  className="flex w-full min-h-[44px] items-center justify-between gap-2 py-2 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {item.descricao}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {formatarDataBR(item.data)} ·{' '}
                      {item.tipo === 'receitas' ? 'Receita' : 'Compra/despesa'}
                    </span>
                  </span>
                  <strong className="tabular-money shrink-0 text-sm">
                    {item.tipo === 'receitas' ? '+' : '-'}
                    {formatarMoedaBRL(item.centavos)}
                  </strong>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
