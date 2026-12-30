import {
  gerarRelatorioMensal,
  type DadosRelatorioMensal,
} from '@/domain/finance/relatorioMensal';
import { resumirOrcamentos } from '@/domain/finance/orcamentos';
import { calcularMetaInvestimento } from '@/domain/finance/metas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/useToast';
import { useMemo, useRef, useState } from 'react';
import { ComparacoesPanel } from './ComparacoesPanel';
import { AgendaFinanceiraPanel } from './AgendaFinanceiraPanel';
import { BarChart3, Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { referenciaCompetencia } from '@/domain/finance/date';
import {
  calcularEstatisticasMes,
  montarAgendaMensal,
  type VisaoFinanceira,
} from '@/domain/finance/estatisticas';
import { calcularFechamentoMensal } from '@/domain/finance/fechamentoMensal';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { FechamentoMensalPanel } from '@/features/estatisticas/FechamentoMensalPanel';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

function formatarReaisEixo(centavos: number): string {
  return `R$ ${Math.round(centavos / 100)}`;
}

export default function EstatisticasScreen() {
  const {
    competencia,
    configuracao,
    ocultarValores,
    abaEstatistica: aba,
    setAbaEstatistica: setAba,
  } = useApp();
  const dados = useDadosFinanceiros();
  const { notificar } = useToast();
  const [visao, setVisao] = useState<VisaoFinanceira>('competencia_mensal');

  const dataHoje = referenciaCompetencia(competencia);
  const stats = useMemo(
    () =>
      calcularEstatisticasMes(
        competencia,
        dados.receitas,
        dados.despesas,
        dados.categorias,
        dados.parcelasCartao,
        dados.aportes,
        {
          visao,
          dataReferencia: dataHoje,
          comprasCartao: dados.comprasCartao,
          pagamentosFatura: dados.pagamentosFatura,
        }
      ),
    [
      competencia,
      visao,
      dataHoje,
      dados.receitas,
      dados.despesas,
      dados.categorias,
      dados.parcelasCartao,
      dados.comprasCartao,
      dados.pagamentosFatura,
      dados.aportes,
    ]
  );

  const agenda = useMemo(
    () =>
      montarAgendaMensal(
        competencia,
        dataHoje,
        dados.receitas,
        dados.despesas,
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        dados.comprasCartao
      ),
    [
      competencia,
      dataHoje,
      dados.receitas,
      dados.despesas,
      dados.faturas,
      dados.parcelasCartao,
      dados.pagamentosFatura,
      dados.comprasCartao,
    ]
  );

  const temDadosSerie = stats.serie6Meses.some(
    (s) => s.receitasCentavos > 0 || s.despesasCentavos > 0 || s.aportesCentavos > 0
  );

  const fechamento = useMemo(
    () =>
      calcularFechamentoMensal({
        competencia,
        dataReferencia: dataHoje,
        comprasCartao: dados.comprasCartao,
        receitas: dados.receitas,
        despesas: dados.despesas,
        categorias: dados.categorias,
        cartoes: dados.cartoes,
        faturas: dados.faturas,
        parcelasCartao: dados.parcelasCartao,
        pagamentosFatura: dados.pagamentosFatura,
        reservas: dados.reservas,
        aportes: dados.aportes,
        resgates: dados.resgates,
        emergencias: dados.emergencias,
      }),
    [competencia, dados, dataHoje]
  );

  const [gerandoPdf, setGerandoPdf] = useState(false);
  const pdfEmCurso = useRef(false);

  // Reutiliza o fechamento, o orçamento e a posição de investimentos da tela.
  function dadosRelatorio(): DadosRelatorioMensal {
    const patrimonio = dados.investimentos.reduce(
      (s, inv) =>
        s +
        calcularPosicaoCdb(
          inv,
          dados.aportes,
          dados.resgates,
          {
            taxaCdiAnualConstante: configuracao?.taxaCdiAnualManual,
            serieHistoricaCdi: configuracao?.serieHistoricaCdi,
          },
          dataHoje
        ).patrimonioConsideradoCentavos,
      0
    );
    const em = dados.emergencias.filter(
      (e) => e.competencia === competencia && e.dataRetirada <= dataHoje
    );
    return {
      fechamento,
      orcamentos: resumirOrcamentos(
        dados.categorias,
        dados.despesas,
        dados.orcamentos,
        competencia,
        dataHoje
      ),
      meta: calcularMetaInvestimento(
        dados.receitas,
        dados.aportes,
        competencia,
        dataHoje
      ),
      patrimonio,
      retiradas: em.reduce((s, e) => s + e.valorRetiradoCentavos, 0),
      reposicoes: em.reduce((s, e) => s + e.valorRepostoCentavos, 0),
      ref: dataHoje,
    };
  }

  // Mantém a impressão como alternativa ao download direto.
  function abrirRelatorio() {
    if (ocultarValores) return;
    const html = gerarRelatorioMensal(dadosRelatorio());
    const janela = window.open('', '_blank');
    if (!janela) {
      notificar('Permita abrir a janela de impressão.', 'error');
      return;
    }
    janela.opener = null;
    janela.document.open();
    janela.document.write(html);
    janela.document.close();
  }

  // Gera o arquivo sem popup ou conexão externa, com proteção de privacidade.
  async function baixarPdf() {
    if (ocultarValores || pdfEmCurso.current) return;
    pdfEmCurso.current = true;
    setGerandoPdf(true);
    try {
      const entrada = dadosRelatorio();
      const { gerarRelatorioPdf } = await import('@/services/relatorioPdf');
      if (document.documentElement.dataset.privacidade === 'oculta') return;
      gerarRelatorioPdf(entrada).save(
        `contas-em-dia-relatorio-${entrada.fechamento.competencia}.pdf`
      );
      notificar('Download do relatório PDF solicitado.', 'success');
    } catch {
      console.warn('[Relatório] Falha ao gerar PDF local.');
      notificar(
        'Não foi possível gerar o PDF. Tente novamente ou use Imprimir.',
        'error'
      );
    } finally {
      pdfEmCurso.current = false;
      setGerandoPdf(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="primary"
          disabled={ocultarValores || gerandoPdf}
          title={
            ocultarValores ? 'Mostre os valores antes de gerar o relatório' : undefined
          }
          onClick={() => void baixarPdf()}
          aria-label="Relatório mensal PDF"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {gerandoPdf ? 'Gerando PDF...' : 'Relatório mensal PDF'}
        </Button>
        <Button
          variant="secondary"
          disabled={ocultarValores || gerandoPdf}
          onClick={abrirRelatorio}
        >
          <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
        </Button>
      </div>
      <FechamentoMensalPanel fechamento={fechamento} />
      <div className="inline-flex rounded-control border border-line-subtle bg-surface-primary p-1">
        <button
          type="button"
          onClick={() => setAba('graficos')}
          className={`min-h-[38px] rounded-control px-4 text-sm font-medium ${
            aba === 'graficos'
              ? 'bg-accent text-white'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Estatísticas e gráficos
        </button>
        <button
          type="button"
          onClick={() => setAba('agenda')}
          className={`min-h-[38px] rounded-control px-4 text-sm font-medium ${
            aba === 'agenda'
              ? 'bg-accent text-white'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Agenda financeira ({agenda.length})
        </button>
      </div>

      {aba === 'graficos' && (
        <div className="space-y-5">
          <details className="rounded-card border border-line-subtle bg-surface-primary p-3">
            <summary className="cursor-pointer font-medium text-sm">
              Comparações e análises
            </summary>
            <div className="mt-3">
              <ComparacoesPanel />
            </div>
          </details>
          {/* Seletor explícito de visão financeira (B11) e separação de previstas (B10) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface-primary p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">Visão analítica:</span>
              {(
                [
                  { id: 'competencia_mensal', rotulo: 'Competência mensal' },
                  { id: 'data_compra', rotulo: 'Data da compra' },
                  { id: 'fluxo_caixa', rotulo: 'Fluxo de caixa' },
                ] as const
              ).map((opcao) => (
                <button
                  key={opcao.id}
                  type="button"
                  onClick={() => setVisao(opcao.id)}
                  className={`min-h-[34px] rounded-control px-3 text-xs font-medium ${
                    visao === opcao.id
                      ? 'bg-accent text-white'
                      : 'border border-line-subtle bg-surface-secondary text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {opcao.rotulo}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span>Previstas fora dos gráficos realizados:</span>
              <Badge
                tone={stats.totalDespesasPrevistasCentavos > 0 ? 'warning' : 'neutral'}
              >
                {formatarMoedaBRL(stats.totalDespesasPrevistasCentavos)}
              </Badge>
            </div>
          </div>
          {/* Indicadores-chave */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-ink-muted">Taxa efetiva de economia</p>
              <p className="tabular-money mt-1 text-2xl font-semibold text-semantic-positive">
                {stats.taxaEfetivaEconomia}%
              </p>
            </Card>
            <Card>
              <p className="text-xs text-ink-muted">Comprometimento da renda</p>
              <p className="tabular-money mt-1 text-2xl font-semibold text-ink-primary">
                {stats.comprometimentoRenda}%
              </p>
            </Card>
            <Card>
              <p className="text-xs text-ink-muted">Fixas vs Variáveis</p>
              <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
                {formatarMoedaBRL(stats.fixasCentavos)} /{' '}
                {formatarMoedaBRL(stats.variaveisCentavos)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-ink-muted">Frequência de compras</p>
              <p className="tabular-money mt-1 text-2xl font-semibold text-ink-primary">
                {stats.frequenciaCompras}
              </p>
            </Card>
          </div>

          {ocultarValores ? (
            <Card>
              <p className="text-sm text-ink-muted">
                Gráficos ocultos enquanto a privacidade visual está ativa.
              </p>
            </Card>
          ) : !temDadosSerie && stats.porCategoria.length === 0 ? (
            <EmptyState
              icone={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
              titulo="Sem dados financeiros para gráficos"
              descricao="Os gráficos são gerados exclusivamente com seus lançamentos reais — nunca com dados fictícios."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Card>
                <h2 className="text-sm font-semibold text-ink-primary">
                  Gastos por categoria ({competencia})
                </h2>
                {stats.porCategoria.length === 0 ? (
                  <p className="mt-4 text-xs text-ink-muted">Sem despesas neste mês.</p>
                ) : (
                  <>
                    <div className="mt-3 h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={stats.porCategoria}
                            dataKey="totalCentavos"
                            nameKey="nome"
                            innerRadius={56}
                            outerRadius={88}
                            paddingAngle={2}
                          >
                            {stats.porCategoria.map((item) => (
                              <Cell key={item.categoriaId} fill={item.cor} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(v: number) => formatarMoedaBRL(Math.round(v))}
                          />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="sr-only">
                      Resumo textual de gastos por categoria:{' '}
                      {stats.porCategoria
                        .map(
                          (c) =>
                            `${c.nome}: ${formatarMoedaBRL(c.totalCentavos)} (${c.percentual}%)`
                        )
                        .join('; ')}
                      .
                    </p>
                  </>
                )}
              </Card>

              <Card>
                <h2 className="text-sm font-semibold text-ink-primary">
                  Receitas versus despesas (últimos 6 meses)
                </h2>
                <div className="mt-3 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.serie6Meses}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="rotulo" fontSize={12} />
                      <YAxis tickFormatter={formatarReaisEixo} fontSize={12} />
                      <Tooltip
                        formatter={(v: number) => formatarMoedaBRL(Math.round(v))}
                      />
                      <Legend />
                      <Bar
                        dataKey="receitasCentavos"
                        name="Receitas"
                        fill="#15803d"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="despesasCentavos"
                        name="Despesas"
                        fill="#b91c1c"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="xl:col-span-2">
                <h2 className="text-sm font-semibold text-ink-primary">
                  Evolução mensal: mercado, cartões e aportes
                </h2>
                <div className="mt-3 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.serie6Meses}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="rotulo" fontSize={12} />
                      <YAxis tickFormatter={formatarReaisEixo} fontSize={12} />
                      <Tooltip
                        formatter={(v: number) => formatarMoedaBRL(Math.round(v))}
                      />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="mercadoCentavos"
                        name="Mercado"
                        stroke="#16a34a"
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="cartoesCentavos"
                        name="Cartões"
                        stroke="#ea580c"
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="aportesCentavos"
                        name="Aportes"
                        stroke="#0071e3"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <details className="mt-3 border-t border-line-subtle pt-2 text-xs text-ink-secondary">
                  <summary className="cursor-pointer font-medium text-ink-primary">
                    Ver tabela alternativa acessível dos últimos 6 meses
                  </summary>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-line-subtle text-ink-muted">
                          <th className="py-1.5 pr-3">Mês</th>
                          <th className="py-1.5 pr-3 text-right">Receitas</th>
                          <th className="py-1.5 pr-3 text-right">Despesas</th>
                          <th className="py-1.5 pr-3 text-right">Mercado</th>
                          <th className="py-1.5 pr-3 text-right">Cartões</th>
                          <th className="py-1.5 text-right">Aportes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line-subtle tabular-money">
                        {stats.serie6Meses.map((s) => (
                          <tr key={s.competencia}>
                            <td className="py-1.5 pr-3 font-medium text-ink-primary">
                              {s.rotulo}
                            </td>
                            <td className="py-1.5 pr-3 text-right">
                              {formatarMoedaBRL(s.receitasCentavos)}
                            </td>
                            <td className="py-1.5 pr-3 text-right">
                              {formatarMoedaBRL(s.despesasCentavos)}
                            </td>
                            <td className="py-1.5 pr-3 text-right">
                              {formatarMoedaBRL(s.mercadoCentavos)}
                            </td>
                            <td className="py-1.5 pr-3 text-right">
                              {formatarMoedaBRL(s.cartoesCentavos)}
                            </td>
                            <td className="py-1.5 text-right">
                              {formatarMoedaBRL(s.aportesCentavos)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </Card>
            </div>
          )}

          {/* Rankings reais */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <h3 className="text-sm font-semibold text-ink-primary">
                Maiores despesas do mês
              </h3>
              {stats.maioresDespesas.length === 0 ? (
                <p className="mt-3 text-xs text-ink-muted">Sem registros.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {stats.maioresDespesas.map((d) => (
                    <li key={d.id} className="flex justify-between gap-2">
                      <span className="truncate text-ink-secondary">{d.descricao}</span>
                      <span className="tabular-money font-semibold text-ink-primary">
                        {formatarMoedaBRL(d.valorCentavos)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <h3 className="text-sm font-semibold text-ink-primary">
                Ranking de estabelecimentos
              </h3>
              {stats.rankingEstabelecimentos.length === 0 ? (
                <p className="mt-3 text-xs text-ink-muted">
                  Nenhum estabelecimento informado.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {stats.rankingEstabelecimentos.map((e) => (
                    <li key={e.estabelecimento} className="flex justify-between gap-2">
                      <span className="truncate text-ink-secondary">
                        {e.estabelecimento} ({e.quantidade}x)
                      </span>
                      <span className="tabular-money font-semibold text-ink-primary">
                        {formatarMoedaBRL(e.totalCentavos)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {aba === 'agenda' && <AgendaFinanceiraPanel agenda={agenda} />}
    </div>
  );
}
