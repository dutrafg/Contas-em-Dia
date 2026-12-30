import { definirOrcamentoMensal } from '@/data/repositories/despesaRepository';
import { useMemo, useState } from 'react';
import { CreditCard, RotateCcw, Wallet } from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/useToast';
import {
  criarCartao,
  estornarCompraCartao,
  pagarFatura,
} from '@/data/repositories/cartaoRepository';
import {
  avaliarCicloESituacaoFatura,
  calcularDatasFatura,
  calcularCompromissosFuturosCartoes,
  calcularResumoCartao,
  valorLiquidoParcela,
} from '@/domain/finance/cartoes';
import {
  formatarCompetenciaBR,
  formatarDataBR,
  hojeCivil,
  referenciaCompetencia,
} from '@/domain/finance/date';
import { avaliarLimite } from '@/domain/finance/limites';
import { reaisParaCentavos } from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

export function CartoesScreen() {
  const { competencia } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const [visao, setVisao] = useState<'competencia' | 'data_compra'>('competencia');
  const [modalCartao, setModalCartao] = useState(false);

  // Form cartão
  const [pagamento, setPagamento] = useState<{ id: string; max: number } | null>(null);
  const [pgValor, setPgValor] = useState('');
  const [pgData, setPgData] = useState('');
  const [limiteGlobal, setLimiteGlobal] = useState('');
  const [nome, setNome] = useState('');
  const [instituicao, setInstituicao] = useState('Banco Inter');
  const [limBancario, setLimBancario] = useState('');
  const [limPessoal, setLimPessoal] = useState('');
  const [fechamento, setFechamento] = useState('15');
  const [vencimento, setVencimento] = useState('25');
  const [cor, setCor] = useState('#ea580c');

  const cartoesAtivos = useMemo(
    () => dados.cartoes.filter((c) => !c.arquivado),
    [dados.cartoes]
  );

  const compromissosFuturos = useMemo(
    () =>
      calcularCompromissosFuturosCartoes(
        dados.faturas,
        dados.parcelasCartao,
        dados.pagamentosFatura,
        competencia,
        6
      ),
    [dados.faturas, dados.parcelasCartao, dados.pagamentosFatura, competencia]
  );

  function abrirNovoCartao() {
    setNome('');
    setInstituicao('Banco Inter');
    setLimBancario('');
    setLimPessoal('');
    setFechamento('15');
    setVencimento('25');
    setCor('#ea580c');
    setModalCartao(true);
  }

  function fecharModalCartao() {
    setModalCartao(false);
    setNome('');
    setLimBancario('');
    setLimPessoal('');
  }

  async function salvarCartao(e: React.FormEvent) {
    e.preventDefault();
    try {
      await criarCartao({
        nome,
        instituicao,
        limiteBancarioCentavos: limBancario.trim() ? reaisParaCentavos(limBancario) : 0,
        limitePessoalCentavos: limPessoal.trim() ? reaisParaCentavos(limPessoal) : 0,
        diaFechamento: Number(fechamento),
        diaVencimento: Number(vencimento),
        cor,
      });
      setModalCartao(false);
      setNome('');
      setLimBancario('');
      setLimPessoal('');
      notificar('Cartão cadastrado com sucesso.', 'success');
    } catch {
      notificar('Verifique os dados do cartão.', 'error');
    }
  }

  const comprasPorData = useMemo(
    () =>
      dados.comprasCartao
        .filter((c) => !c.estornada && c.dataCompra.startsWith(competencia))
        .sort((a, b) => b.dataCompra.localeCompare(a.dataCompra)),
    [dados.comprasCartao, competencia]
  );

  const parcelasCompetencia = useMemo(
    () =>
      dados.parcelasCartao.filter((p) => !p.estornada && p.competencia === competencia),
    [dados.parcelasCartao, competencia]
  );

  const mapaCompras = useMemo(
    () => new Map(dados.comprasCartao.map((c) => [c.id, c])),
    [dados.comprasCartao]
  );

  return (
    <div className="space-y-5">
      <Card>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await definirOrcamentoMensal(
                competencia,
                'cartoes_total',
                reaisParaCentavos(limiteGlobal)
              );
              setLimiteGlobal('');
              notificar('Limite global salvo.', 'success');
            } catch {
              notificar('Informe um limite válido.', 'error');
            }
          }}
        >
          <Input
            label="Limite global pessoal do mês (R$)"
            value={limiteGlobal}
            onChange={(e) => setLimiteGlobal(e.target.value)}
            placeholder={formatarMoedaBRL(
              dados.orcamentos.find(
                (o) => o.competencia === competencia && o.escopo === 'cartoes_total'
              )?.limiteCentavos ?? 0
            )}
          />
          <Button type="submit" size="sm">
            Salvar limite global
          </Button>
        </form>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-control border border-line-subtle bg-surface-primary p-1">
          <button
            type="button"
            onClick={() => setVisao('competencia')}
            className={`min-h-[38px] rounded-control px-3 text-xs font-medium sm:text-sm ${
              visao === 'competencia'
                ? 'bg-accent text-white'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Por mês de fechamento
          </button>
          <button
            type="button"
            onClick={() => setVisao('data_compra')}
            className={`min-h-[38px] rounded-control px-3 text-xs font-medium sm:text-sm ${
              visao === 'data_compra'
                ? 'bg-accent text-white'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Por data da compra
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={abrirNovoCartao}>
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Novo cartão
          </Button>
        </div>
      </div>

      {cartoesAtivos.length === 0 ? (
        <EmptyState
          icone={<CreditCard className="h-6 w-6" aria-hidden="true" />}
          titulo="Nenhum cartão cadastrado"
          descricao="Cadastre seus cartões separando o limite bancário do seu limite pessoal de gastos."
          acao={<Button onClick={abrirNovoCartao}>Cadastrar cartão</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {cartoesAtivos.map((cartao) => {
              const resumo = calcularResumoCartao(
                cartao,
                dados.faturas,
                dados.parcelasCartao,
                dados.pagamentosFatura,
                competencia
              );
              const avPessoal = avaliarLimite(
                resumo.faturaAtualCentavos,
                cartao.limitePessoalCentavos
              );
              const faturaAtual = dados.faturas.find(
                (f) => f.cartaoId === cartao.id && f.competencia === competencia
              );
              const avaliacaoFatura = faturaAtual
                ? avaliarCicloESituacaoFatura(
                    faturaAtual,
                    resumo.faturaAtualCentavos,
                    resumo.valorPagoFaturaAtualCentavos +
                      resumo.creditoAplicadoFaturaAtualCentavos,
                    referenciaCompetencia(competencia)
                  )
                : null;

              return (
                <Card key={cartao.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: cartao.cor }}
                        aria-hidden="true"
                      />
                      <div>
                        <h2 className="text-base font-semibold text-ink-primary">
                          {cartao.nome}
                        </h2>
                        <p className="text-xs text-ink-muted">
                          {cartao.instituicao} · Fecha dia {cartao.diaFechamento} · Vence
                          dia {cartao.diaVencimento}
                        </p>
                      </div>
                    </div>
                    <Badge tone={avPessoal.tom}>{avPessoal.rotulo}</Badge>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-ink-secondary">
                        Fechamento {competencia}
                        {faturaAtual && (
                          <span className="block text-xs">
                            Vence em {formatarDataBR(faturaAtual.dataVencimento)}
                          </span>
                        )}
                      </span>
                      <span className="tabular-money font-semibold text-ink-primary">
                        {formatarMoedaBRL(resumo.faturaAtualCentavos)} /{' '}
                        {formatarMoedaBRL(cartao.limitePessoalCentavos)}
                      </span>
                    </div>
                    <ProgressBar
                      percentual={avPessoal.percentual}
                      tone={avPessoal.tom}
                      rotuloAcessivel={`Uso do limite pessoal do cartão ${cartao.nome}`}
                    />
                  </div>

                  <p className="text-xs text-ink-secondary">
                    {avPessoal.limiteCentavos > 0 ? (
                      <>
                        Limite pessoal{' '}
                        {avPessoal.restanteCentavos < 0 ? 'excedido em' : 'disponível'}:{' '}
                        <strong>
                          {formatarMoedaBRL(Math.abs(avPessoal.restanteCentavos))}
                        </strong>
                      </>
                    ) : (
                      'Limite pessoal não configurado'
                    )}
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">Limite bancário disponível</p>
                      <p className="tabular-money mt-0.5 font-semibold text-ink-primary">
                        {formatarMoedaBRL(resumo.limiteBancarioDisponivelCentavos)}
                      </p>
                    </div>
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">Parcelas futuras</p>
                      <p className="tabular-money mt-0.5 font-semibold text-ink-primary">
                        {formatarMoedaBRL(resumo.parcelasFuturasCentavos)}
                      </p>
                    </div>
                  </div>
                  {avaliacaoFatura && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-canvas px-2.5 py-2 text-xs">
                      <span className="text-ink-secondary">
                        Ciclo:{' '}
                        <strong>
                          {avaliacaoFatura.ciclo === 'fechada' ? 'Fechada' : 'Aberta'}
                        </strong>
                        {' · '}Pago:{' '}
                        <strong className="tabular-money">
                          {formatarMoedaBRL(resumo.valorPagoFaturaAtualCentavos)}
                        </strong>
                        {resumo.creditoAplicadoFaturaAtualCentavos > 0 && (
                          <span>
                            · Crédito aplicado:{' '}
                            {formatarMoedaBRL(resumo.creditoAplicadoFaturaAtualCentavos)}
                          </span>
                        )}
                        {resumo.creditoTotalCartaoCentavos > 0 && (
                          <>
                            {' · '}Crédito disponível no cartão:{' '}
                            <strong className="tabular-money text-semantic-positive">
                              {formatarMoedaBRL(resumo.creditoTotalCartaoCentavos)}
                            </strong>
                          </>
                        )}
                      </span>
                      <Badge
                        tone={
                          avaliacaoFatura.emAtraso
                            ? 'danger'
                            : avaliacaoFatura.situacaoPagamento === 'paga' ||
                                avaliacaoFatura.situacaoPagamento === 'credito'
                              ? 'positive'
                              : avaliacaoFatura.situacaoPagamento === 'parcial'
                                ? 'warning'
                                : 'neutral'
                        }
                      >
                        {avaliacaoFatura.emAtraso
                          ? 'Vencida'
                          : avaliacaoFatura.situacaoPagamento === 'paga'
                            ? 'Paga'
                            : avaliacaoFatura.situacaoPagamento === 'credito'
                              ? 'Crédito gerado'
                              : avaliacaoFatura.situacaoPagamento === 'parcial'
                                ? 'Parcial'
                                : avaliacaoFatura.situacaoPagamento === 'quitada_zerada'
                                  ? 'Sem saldo a pagar'
                                  : avaliacaoFatura.ciclo === 'fechada'
                                    ? 'Fechada (a pagar)'
                                    : 'Em aberto'}
                      </Badge>
                    </div>
                  )}

                  {faturaAtual && resumo.saldoRestanteFaturaAtualCentavos > 0 && (
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setPagamento({
                            id: faturaAtual.id,
                            max: resumo.saldoRestanteFaturaAtualCentavos,
                          });
                          setPgValor(
                            (resumo.saldoRestanteFaturaAtualCentavos / 100)
                              .toFixed(2)
                              .replace('.', ',')
                          );
                          setPgData(
                            hojeCivil() < '2027-01-01' ? '2027-01-01' : hojeCivil()
                          );
                        }}
                      >
                        <Wallet className="h-4 w-4" aria-hidden="true" />
                        Pagar fatura (
                        {formatarMoedaBRL(resumo.saldoRestanteFaturaAtualCentavos)})
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          {/* Compromissos futuros */}
          <Card>
            <h3 className="text-sm font-semibold text-ink-primary">
              Faturas a pagar por vencimento (6 meses)
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {compromissosFuturos.map((item) => (
                <div
                  key={item.competencia}
                  className="rounded-control bg-surface-canvas p-2.5 text-center"
                >
                  <p className="text-xs text-ink-muted">{item.competencia}</p>
                  <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
                    {formatarMoedaBRL(item.totalCentavos)}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* Listagem separada por visão */}
          <Card>
            <h3 className="text-sm font-semibold text-ink-primary">
              {visao === 'competencia'
                ? `Parcelas na fatura de ${formatarCompetenciaBR(competencia)}`
                : `Compras realizadas em ${formatarCompetenciaBR(competencia)}`}
            </h3>

            {visao === 'competencia' ? (
              parcelasCompetencia.length === 0 ? (
                <p className="mt-3 text-xs text-ink-muted">
                  Nenhuma parcela prevista nesta fatura.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-line-subtle">
                  {parcelasCompetencia.map((p) => {
                    const compra = mapaCompras.get(p.compraCartaoId);
                    return (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-2 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-medium text-ink-primary">
                            {compra?.descricao ?? 'Compra'}{' '}
                            <span className="text-xs text-ink-muted">
                              ({p.numeroParcela}/{p.totalParcelas})
                            </span>
                          </p>
                          <p className="text-xs text-ink-muted">
                            Compra em {compra ? formatarDataBR(compra.dataCompra) : '-'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="tabular-money font-semibold text-ink-primary">
                            {formatarMoedaBRL(valorLiquidoParcela(p))}
                          </span>
                          {compra && (
                            <button
                              type="button"
                              aria-label={`Estornar ${compra.descricao}`}
                              onClick={async () => {
                                if (
                                  !window.confirm('Confirmar estorno integral da compra?')
                                )
                                  return;
                                await estornarCompraCartao(
                                  compra.id,
                                  undefined,
                                  hojeCivil() < compra.dataCompra
                                    ? compra.dataCompra
                                    : hojeCivil()
                                );
                                notificar('Compra estornada.', 'info');
                              }}
                              className="flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary"
                            >
                              <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : comprasPorData.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">
                Nenhuma compra registrada com data neste mês.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-line-subtle">
                {comprasPorData.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-ink-primary">{c.descricao}</p>
                      <p className="text-xs text-ink-muted">
                        {formatarDataBR(c.dataCompra)} · {c.quantidadeParcelas}x
                      </p>
                    </div>
                    <span className="tabular-money font-semibold text-ink-primary">
                      {formatarMoedaBRL(c.valorTotalCentavos)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      {/* MODAL NOVO CARTÃO */}
      <Modal
        aberto={!!pagamento}
        titulo="Registrar pagamento da fatura"
        onFechar={() => setPagamento(null)}
      >
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pagamento) return;
            try {
              await pagarFatura(pagamento.id, reaisParaCentavos(pgValor), pgData);
              setPagamento(null);
              notificar('Pagamento da fatura registrado.', 'success');
            } catch (e) {
              notificar(e instanceof Error ? e.message : 'Pagamento inválido.', 'error');
            }
          }}
        >
          <p className="text-sm">Saldo devido: {formatarMoedaBRL(pagamento?.max ?? 0)}</p>
          <Input
            label="Valor a pagar (R$)"
            value={pgValor}
            onChange={(e) => setPgValor(e.target.value)}
            required
          />
          <Input
            label="Data do pagamento"
            type="date"
            value={pgData}
            onChange={(e) => setPgData(e.target.value)}
            required
          />
          <Button type="submit">Confirmar pagamento</Button>
        </form>
      </Modal>
      <Modal
        aberto={modalCartao}
        titulo="Cadastrar cartão de crédito"
        onFechar={fecharModalCartao}
      >
        <form onSubmit={salvarCartao} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Nome do cartão"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Inter Mastercard"
            />
            <Input
              label="Instituição"
              required
              value={instituicao}
              onChange={(e) => setInstituicao(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Limite bancário (R$, opcional)"
              value={limBancario}
              onChange={(e) => setLimBancario(e.target.value)}
              placeholder="5000,00"
            />
            <Input
              label="Limite pessoal (R$, opcional)"
              value={limPessoal}
              onChange={(e) => setLimPessoal(e.target.value)}
              placeholder="1500,00"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Dia fechamento"
              type="number"
              min={1}
              max={31}
              value={fechamento}
              onChange={(e) => setFechamento(e.target.value)}
            />
            <Input
              label="Dia vencimento"
              type="number"
              min={1}
              max={31}
              value={vencimento}
              onChange={(e) => setVencimento(e.target.value)}
            />
            <Input
              label="Cor"
              type="color"
              value={cor}
              onChange={(e) => setCor(e.target.value)}
            />
          </div>
          {(() => {
            const df = Math.min(31, Math.max(1, Number(fechamento) || 15));
            const dv = Math.min(31, Math.max(1, Number(vencimento) || 25));
            const exemplo = calcularDatasFatura(competencia, df, dv);
            return (
              <div className="rounded-control border border-line-subtle bg-surface-canvas p-3 text-xs text-ink-secondary">
                <p className="font-medium text-ink-primary">
                  Como funciona o ciclo deste cartão
                </p>
                <p className="mt-1">
                  Compras até o dia <strong>{df}</strong> entram na fatura de{' '}
                  <strong>{formatarCompetenciaBR(competencia)}</strong> (fechamento em{' '}
                  {formatarDataBR(exemplo.dataFechamento)}, vencimento em{' '}
                  <strong>{formatarDataBR(exemplo.dataVencimento)}</strong>). Compras após
                  o dia {df} vão para a fatura seguinte. A regra inclui o dia do
                  fechamento; confira o ciclo efetivo no seu banco.
                </p>
              </div>
            );
          })()}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={fecharModalCartao}>
              Cancelar
            </Button>
            <Button type="submit">Salvar cartão</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
