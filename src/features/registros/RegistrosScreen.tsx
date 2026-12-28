import { useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { CampoDinheiro } from '@/components/ui/CampoDinheiro';
import { ConfirmacaoModal } from '@/components/ui/ConfirmacaoModal';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/useToast';
import { registrarCompraCartao } from '@/data/repositories/cartaoRepository';
import {
  atualizarDespesa,
  criarDespesa,
  definirOrcamentoMensal,
  duplicarDespesa,
  excluirDespesa,
  restaurarDespesaExcluida,
} from '@/data/repositories/despesaRepository';
import {
  confirmarRecebimentoReceita,
  criarReceita,
  excluirReceita,
} from '@/data/repositories/receitaRepository';
import {
  dataPadraoCompetencia,
  formatarDataBR,
  diaDecorridoCompetencia,
  referenciaCompetencia,
} from '@/domain/finance/date';
import { simularImpactoLimite } from '@/domain/finance/limites';
import {
  calcularAnaliseMercado,
  CATEGORIA_MERCADO_ID,
  separarMercadoMes,
} from '@/domain/finance/mercado';
import { formatarMoedaBRL, reaisParaCentavos } from '@/domain/finance/money';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import type {
  Despesa,
  Receita,
  FormaPagamento,
  OrigemReceita,
  SituacaoDespesa,
  SituacaoReceita,
  TipoDespesa,
} from '@/domain/types/finance';
import { MercadoTab } from '@/features/registros/MercadoTab';
import { RecorrenciasPanel } from './RecorrenciasPanel';
import { ReceitasTab } from '@/features/registros/ReceitasTab';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

type AbaRegistros = 'despesas' | 'receitas' | 'mercado';

const FORMAS_PAGAMENTO: Array<{ id: FormaPagamento; rotulo: string }> = [
  { id: 'pix', rotulo: 'Pix' },
  { id: 'debito', rotulo: 'Débito' },
  { id: 'credito', rotulo: 'Crédito' },
  { id: 'dinheiro', rotulo: 'Dinheiro' },
  { id: 'boleto', rotulo: 'Boleto' },
  { id: 'transferencia', rotulo: 'Transferência' },
];

export function RegistrosScreen() {
  const { competencia, configuracao } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const [aba, setAba] = useState<AbaRegistros>('despesas');
  const [busca, setBusca] = useState('');
  const [buscarTodosMeses, setBuscarTodosMeses] = useState(false);
  const [filtroCategoria, setFiltroCategoria] = useState('todas');
  const [filtroForma, setFiltroForma] = useState<'todas' | FormaPagamento>('todas');
  const [filtroSituacao, setFiltroSituacao] = useState<'todas' | SituacaoDespesa>(
    'todas'
  );
  const [limiteExibicao, setLimiteExibicao] = useState(50);

  // Modais
  const [modalDespesa, setModalDespesa] = useState(false);
  const [despesaEditando, setDespesaEditando] = useState<Despesa | null>(null);
  const [modalReceita, setModalReceita] = useState(false);
  const [receitaParaExcluir, setReceitaParaExcluir] = useState<Receita | null>(null);

  // Formulário Despesa
  const [despDesc, setDespDesc] = useState('');
  const [despValor, setDespValor] = useState('');
  const [despCategoria, setDespCategoria] = useState(CATEGORIA_MERCADO_ID);
  const [despData, setDespData] = useState(() => dataPadraoCompetencia(competencia));
  const [despForma, setDespForma] = useState<FormaPagamento>('pix');
  const [despCartao, setDespCartao] = useState('');
  const [despParcelas, setDespParcelas] = useState('1');
  const [despEstab, setDespEstab] = useState('');
  const [despTipo, setDespTipo] = useState<TipoDespesa>('variavel');
  const [despSituacao, setDespSituacao] = useState<SituacaoDespesa>('realizada');

  // Formulário Receita
  const [recDesc, setRecDesc] = useState('');
  const [recOrigem, setRecOrigem] = useState<OrigemReceita>('salario');
  const [recValor, setRecValor] = useState('');
  const [recData, setRecData] = useState(() => dataPadraoCompetencia(competencia));
  const [recSituacao, setRecSituacao] = useState<SituacaoReceita>('recebida');

  // Limite de Mercado
  const [limiteMercadoInput, setLimiteMercadoInput] = useState('');

  const categoriasAtivas = useMemo(
    () => dados.categorias.filter((c) => !c.arquivada),
    [dados.categorias]
  );
  const mapaCategorias = useMemo(
    () => new Map(dados.categorias.map((c) => [c.id, c])),
    [dados.categorias]
  );

  const despesasMes = useMemo(
    () =>
      dados.despesas
        .filter((d) => (buscarTodosMeses ? true : d.competencia === competencia))
        .filter((d) =>
          filtroCategoria === 'todas' ? true : d.categoriaId === filtroCategoria
        )
        .filter((d) =>
          filtroForma === 'todas' ? true : d.formaPagamento === filtroForma
        )
        .filter((d) =>
          filtroSituacao === 'todas' ? true : d.situacao === filtroSituacao
        )
        .filter((d) => {
          if (!busca.trim()) return true;
          const q = busca.toLowerCase();
          const nomeCat = mapaCategorias.get(d.categoriaId)?.nome.toLowerCase() ?? '';
          return (
            d.descricao.toLowerCase().includes(q) ||
            nomeCat.includes(q) ||
            (d.estabelecimento?.toLowerCase().includes(q) ?? false)
          );
        })
        .sort((a, b) => b.data.localeCompare(a.data)),
    [
      dados.despesas,
      competencia,
      buscarTodosMeses,
      filtroCategoria,
      filtroForma,
      filtroSituacao,
      busca,
      mapaCategorias,
    ]
  );

  const despesasVisiveis = useMemo(
    () => despesasMes.slice(0, limiteExibicao),
    [despesasMes, limiteExibicao]
  );

  const despesasAgrupadasPorDia = useMemo(() => {
    const grupos = new Map<string, Despesa[]>();
    for (const d of despesasVisiveis) {
      const lista = grupos.get(d.data);
      if (lista) lista.push(d);
      else grupos.set(d.data, [d]);
    }
    return [...grupos.entries()];
  }, [despesasVisiveis]);

  const receitasMes = useMemo(
    () =>
      dados.receitas
        .filter((r) => r.competencia === competencia)
        .sort((a, b) => b.dataPrevista.localeCompare(a.dataPrevista)),
    [dados.receitas, competencia]
  );

  const resumoReceitas = useMemo(
    () =>
      resumirReceitasCompetencia(
        receitasMes,
        dados.reservas.filter((r) => r.competencia === competencia),
        dados.aportes.filter((a) => a.competencia === competencia)
      ),
    [receitasMes, dados.reservas, dados.aportes, competencia]
  );

  const limiteMercadoCentavos = useMemo(
    () =>
      dados.orcamentos.find(
        (o) => o.competencia === competencia && o.escopo === 'mercado'
      )?.limiteCentavos ?? 0,
    [dados.orcamentos, competencia]
  );

  const despesasMercadoMes = useMemo(
    () =>
      dados.despesas.filter(
        (d) => d.competencia === competencia && d.categoriaId === CATEGORIA_MERCADO_ID
      ),
    [dados.despesas, competencia]
  );

  const analiseMercado = useMemo(
    () =>
      calcularAnaliseMercado(
        despesasMercadoMes,
        limiteMercadoCentavos,
        competencia,
        diaDecorridoCompetencia(competencia)
      ),
    [despesasMercadoMes, limiteMercadoCentavos, competencia]
  );

  // Prévia usa a data efetiva do lançamento e exclui a própria despesa durante edição.
  const impactoMercado = useMemo(() => {
    if (despCategoria !== CATEGORIA_MERCADO_ID) return null;
    const comp = despData.slice(0, 7);
    const limite =
      dados.orcamentos.find((o) => o.competencia === comp && o.escopo === 'mercado')
        ?.limiteCentavos ?? 0;
    if (limite <= 0) return null;
    try {
      const centavos = reaisParaCentavos(despValor || '0');
      if (centavos <= 0) return null;
      const referencia = referenciaCompetencia(comp);
      const { realizadoCentavos, previstoCentavos } = separarMercadoMes(
        dados.despesas.filter((d) => d.id !== despesaEditando?.id),
        comp,
        referencia
      );
      const base =
        despSituacao === 'realizada' && despData <= referencia
          ? realizadoCentavos
          : realizadoCentavos + previstoCentavos;
      return simularImpactoLimite(base, centavos, limite);
    } catch {
      return null;
    }
  }, [
    despCategoria,
    despData,
    despValor,
    despSituacao,
    dados.orcamentos,
    dados.despesas,
    despesaEditando?.id,
  ]);

  function resetarFormularioDespesa(categoriaPadrao?: string) {
    setDespesaEditando(null);
    setDespDesc('');
    setDespValor('');
    setDespCategoria(categoriaPadrao ?? categoriasAtivas[0]?.id ?? CATEGORIA_MERCADO_ID);
    setDespData(dataPadraoCompetencia(competencia));
    setDespForma('pix');
    setDespCartao('');
    setDespParcelas('1');
    setDespEstab('');
    setDespTipo('variavel');
    setDespSituacao('realizada');
  }

  function abrirNovaDespesa(categoriaPadrao?: string) {
    resetarFormularioDespesa(categoriaPadrao);
    setModalDespesa(true);
  }

  function abrirEditarDespesa(desp: Despesa) {
    setDespesaEditando(desp);
    setDespDesc(desp.descricao);
    setDespValor((desp.valorCentavos / 100).toFixed(2).replace('.', ','));
    setDespCategoria(desp.categoriaId);
    setDespData(desp.data);
    setDespForma(desp.formaPagamento);
    setDespCartao(desp.cartaoId ?? '');
    setDespParcelas('1');
    setDespEstab(desp.estabelecimento ?? '');
    setDespTipo(desp.tipo);
    setDespSituacao(desp.situacao);
    setModalDespesa(true);
  }

  function fecharModalDespesa() {
    setModalDespesa(false);
    resetarFormularioDespesa();
  }

  function resetarFormularioReceita() {
    setRecDesc('');
    setRecOrigem('salario');
    setRecValor('');
    setRecData(dataPadraoCompetencia(competencia));
    setRecSituacao('recebida');
  }

  function abrirNovaReceita() {
    resetarFormularioReceita();
    setModalReceita(true);
  }

  function fecharModalReceita() {
    setModalReceita(false);
    resetarFormularioReceita();
  }

  const despesaAlterada = Boolean(
    despDesc.trim() || despValor.trim() || despEstab.trim()
  );
  const receitaAlterada = Boolean(recDesc.trim() || recValor.trim());

  async function salvarDespesa(e: React.FormEvent) {
    e.preventDefault();
    try {
      const valorCentavos = reaisParaCentavos(despValor);
      if (!despDesc.trim() || valorCentavos <= 0) {
        notificar('Informe descrição e valor válido.', 'error');
        return;
      }

      if (despesaEditando) {
        await atualizarDespesa(
          {
            ...despesaEditando,
            descricao: despDesc.trim(),
            valorCentavos,
            categoriaId: despCategoria,
            data: despData,
            formaPagamento: despForma,
            cartaoId: despForma === 'credito' ? despCartao || undefined : undefined,
            estabelecimento: despEstab.trim() || undefined,
            tipo: despTipo,
            situacao: despSituacao,
          },
          undefined,
          Math.max(1, Number.parseInt(despParcelas, 10) || 1)
        );
        setDespesaEditando(null);
      } else if (despForma === 'credito' && despSituacao === 'realizada' && despCartao) {
        const qtdParcelas = Math.max(1, Number.parseInt(despParcelas, 10) || 1);
        await registrarCompraCartao({
          cartaoId: despCartao,
          descricao: despDesc,
          valorTotalCentavos: valorCentavos,
          quantidadeParcelas: qtdParcelas,
          dataCompra: despData,
          categoriaId: despCategoria,
          estabelecimento: despEstab || undefined,
        });
      } else {
        await criarDespesa({
          descricao: despDesc,
          valorCentavos,
          categoriaId: despCategoria,
          data: despData,
          formaPagamento: despForma,
          cartaoId: despForma === 'credito' ? despCartao || undefined : undefined,
          estabelecimento: despEstab || undefined,
          tipo: despTipo,
          situacao: despSituacao,
        });
      }

      const eraEdicao = Boolean(despesaEditando);
      fecharModalDespesa();
      notificar(
        eraEdicao ? 'Despesa atualizada com sucesso.' : 'Despesa registrada com sucesso.',
        'success'
      );
    } catch (err: unknown) {
      notificar(err instanceof Error ? err.message : 'Erro ao salvar despesa.', 'error');
    }
  }

  async function salvarReceitaForm(e: React.FormEvent) {
    e.preventDefault();
    try {
      const valorCentavos = reaisParaCentavos(recValor);
      if (!recDesc.trim() || valorCentavos <= 0) {
        notificar('Informe descrição e valor válido.', 'error');
        return;
      }

      await criarReceita({
        descricao: recDesc,
        origem: recOrigem,
        valorCentavos,
        dataPrevista: recData,
        dataRecebimento: recSituacao === 'recebida' ? recData : undefined,
        situacao: recSituacao,
      });

      fecharModalReceita();
      notificar('Receita registrada com sucesso.', 'success');
    } catch (err: unknown) {
      notificar(err instanceof Error ? err.message : 'Erro ao salvar receita.', 'error');
    }
  }

  async function salvarLimiteMercado(e: React.FormEvent) {
    e.preventDefault();
    try {
      const centavos = reaisParaCentavos(limiteMercadoInput);
      await definirOrcamentoMensal(competencia, 'mercado', centavos);
      setLimiteMercadoInput('');
      notificar('Limite mensal de mercado atualizado.', 'success');
    } catch {
      notificar('Informe um valor válido para o limite.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      {/* Seletor de sub-módulos */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Seções de registros"
          className="inline-flex rounded-control border border-line-subtle bg-surface-primary p-1"
        >
          {(
            [
              { id: 'despesas', rotulo: 'Despesas' },
              { id: 'receitas', rotulo: 'Receitas' },
              { id: 'mercado', rotulo: 'Mercado' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={aba === item.id}
              onClick={() => setAba(item.id)}
              className={`min-h-[38px] rounded-control px-4 text-sm font-medium transition-colors ${
                aba === item.id
                  ? 'bg-accent text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {item.rotulo}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {aba === 'receitas' ? (
            <>
              <Button onClick={abrirNovaReceita}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova receita
              </Button>
            </>
          ) : (
            <Button
              onClick={() =>
                abrirNovaDespesa(aba === 'mercado' ? CATEGORIA_MERCADO_ID : undefined)
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nova despesa
            </Button>
          )}
        </div>
      </div>

      {aba !== 'mercado' && <RecorrenciasPanel categorias={categoriasAtivas} />}
      {/* ABA DESPESAS */}
      {aba === 'despesas' && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="relative">
                <Input
                  label="Pesquisar descrição, categoria ou estabelecimento"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Ex.: supermercado, farmácia..."
                />
              </div>
              <Select
                label="Filtrar por categoria"
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
              >
                <option value="todas">Todas as categorias</option>
                {categoriasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-ink-secondary">
                <input
                  type="checkbox"
                  checked={buscarTodosMeses}
                  onChange={(e) => setBuscarTodosMeses(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                Buscar em todos os meses
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filtrar por forma de pagamento"
                  value={filtroForma}
                  onChange={(e) =>
                    setFiltroForma(e.target.value as 'todas' | FormaPagamento)
                  }
                  className="min-h-[36px] rounded-control border border-line-subtle bg-surface-canvas px-2.5 text-xs text-ink-primary"
                >
                  <option value="todas">Todas as formas</option>
                  {FORMAS_PAGAMENTO.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.rotulo}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por situação"
                  value={filtroSituacao}
                  onChange={(e) =>
                    setFiltroSituacao(e.target.value as 'todas' | SituacaoDespesa)
                  }
                  className="min-h-[36px] rounded-control border border-line-subtle bg-surface-canvas px-2.5 text-xs text-ink-primary"
                >
                  <option value="todas">Todas as situações</option>
                  <option value="realizada">Pagas</option>
                  <option value="prevista">Previstas</option>
                </select>
              </div>
            </div>
          </Card>

          {despesasMes.length === 0 ? (
            <EmptyState
              icone={<Search className="h-6 w-6" aria-hidden="true" />}
              titulo="Nenhuma despesa nesta competência"
              descricao="Registre suas compras e contas reais para acompanhar limites, mercado e cartões."
              acao={
                <Button onClick={() => abrirNovaDespesa()}>
                  Registrar primeira despesa
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {despesasAgrupadasPorDia.map(([dia, itensDia]) => {
                const subtotalDia = itensDia.reduce((acc, d) => acc + d.valorCentavos, 0);
                return (
                  <Card key={dia} className="overflow-hidden p-0">
                    <div className="flex items-center justify-between border-b border-line-subtle bg-surface-canvas/70 px-4 py-2 text-xs">
                      <span className="font-semibold text-ink-primary">
                        {formatarDataBR(dia)}
                      </span>
                      <span className="tabular-money font-medium text-ink-secondary">
                        -{formatarMoedaBRL(subtotalDia)}
                      </span>
                    </div>
                    <div className="divide-y divide-line-subtle">
                      {itensDia.map((desp) => {
                        const cat = mapaCategorias.get(desp.categoriaId);
                        return (
                          <div
                            key={desp.id}
                            className="flex flex-wrap items-center justify-between gap-3 p-4"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-medium text-ink-primary">
                                  {desp.descricao}
                                </p>
                                <Badge tone="neutral">{cat?.nome ?? 'Outros'}</Badge>
                                <Badge
                                  tone={
                                    desp.situacao === 'realizada' ? 'info' : 'warning'
                                  }
                                >
                                  {desp.situacao === 'realizada'
                                    ? 'Realizada'
                                    : 'Prevista'}
                                </Badge>
                              </div>
                              <p className="mt-1 text-xs text-ink-muted">
                                {formatarDataBR(desp.data)} ·{' '}
                                {desp.formaPagamento.toUpperCase()}
                                {desp.estabelecimento ? ` · ${desp.estabelecimento}` : ''}
                              </p>
                            </div>

                            <div className="flex flex-wrap justify-end items-center gap-1">
                              <span className="tabular-money text-sm font-semibold text-semantic-danger">
                                -{formatarMoedaBRL(desp.valorCentavos)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Editar ${desp.descricao}`}
                                onClick={() => abrirEditarDespesa(desp)}
                                className="flex h-10 w-10 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Duplicar ${desp.descricao}`}
                                onClick={async () => {
                                  try {
                                    await duplicarDespesa(desp.id);
                                    notificar('Despesa duplicada.', 'info');
                                  } catch (erro) {
                                    notificar(
                                      erro instanceof Error
                                        ? erro.message
                                        : 'Não foi possível duplicar.',
                                      'error'
                                    );
                                  }
                                }}
                                className="flex h-10 w-10 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary"
                              >
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Excluir ${desp.descricao}`}
                                onClick={async () => {
                                  try {
                                    if (
                                      desp.compraCartaoId &&
                                      !window.confirm(
                                        'Excluir compra e todas as parcelas não pagas?'
                                      )
                                    )
                                      return;
                                    const removida = await excluirDespesa(desp.id);
                                    if (removida) {
                                      notificar('Despesa excluída.', 'info', {
                                        rotulo: 'Desfazer',
                                        onClick: () =>
                                          void restaurarDespesaExcluida(removida),
                                      });
                                    } else if (desp.compraCartaoId)
                                      notificar('Compra excluída.', 'info');
                                  } catch (erro) {
                                    notificar(
                                      erro instanceof Error
                                        ? erro.message
                                        : 'Não foi possível excluir.',
                                      'error'
                                    );
                                  }
                                }}
                                className="flex h-10 w-10 items-center justify-center rounded-control text-semantic-danger hover:bg-semantic-danger/10"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
              {despesasMes.length > limiteExibicao && (
                <div className="flex justify-center pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setLimiteExibicao((n) => n + 50)}
                  >
                    Carregar mais ({despesasMes.length - limiteExibicao} restantes)
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ABA RECEITAS */}
      {aba === 'receitas' && (
        <ReceitasTab
          receitasMes={receitasMes}
          resumoReceitas={resumoReceitas}
          onNovaReceita={abrirNovaReceita}
          onConfirmarRecebimento={async (rec) => {
            await confirmarRecebimentoReceita(rec.id, rec.dataPrevista);
            notificar('Recebimento confirmado e reserva calculada.', 'success');
          }}
          onExcluirReceita={async (rec) => {
            setReceitaParaExcluir(rec);
          }}
        />
      )}

      {/* ABA MERCADO */}
      {aba === 'mercado' && (
        <MercadoTab
          analiseMercado={analiseMercado}
          limiteMercadoInput={limiteMercadoInput}
          onChangeLimite={setLimiteMercadoInput}
          onSalvarLimite={salvarLimiteMercado}
        />
      )}

      {/* MODAL NOVA DESPESA */}
      <Modal
        aberto={modalDespesa}
        titulo={despesaEditando ? 'Editar despesa' : 'Registrar despesa'}
        onFechar={fecharModalDespesa}
        temAlteracoesNaoSalvas={despesaAlterada}
      >
        <form onSubmit={salvarDespesa} className="space-y-3">
          <Input
            label="Descrição"
            required
            data-autofocus
            value={despDesc}
            onChange={(e) => setDespDesc(e.target.value)}
            placeholder="Ex.: Supermercado da semana"
          />
          <div className="grid grid-cols-2 gap-3">
            <CampoDinheiro
              label="Valor (R$)"
              required
              value={despValor}
              onChange={setDespValor}
            />
            <Input
              label="Data"
              type="date"
              required
              value={despData}
              onChange={(e) => setDespData(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Categoria"
              value={despCategoria}
              onChange={(e) => setDespCategoria(e.target.value)}
            >
              {categoriasAtivas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
            <Select
              label="Forma de pagamento"
              value={despForma}
              onChange={(e) => setDespForma(e.target.value as FormaPagamento)}
            >
              {FORMAS_PAGAMENTO.map((fp) => (
                <option key={fp.id} value={fp.id}>
                  {fp.rotulo}
                </option>
              ))}
            </Select>
          </div>

          {despForma === 'credito' && (
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Cartão"
                value={despCartao}
                disabled={Boolean(despesaEditando?.compraCartaoId)}
                onChange={(e) => setDespCartao(e.target.value)}
              >
                <option value="">Sem vínculo de cartão</option>
                {dados.cartoes
                  .filter((c) => !c.arquivado)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </Select>
              <Input
                label="Parcelas"
                type="number"
                min={1}
                value={despParcelas}
                disabled={
                  despSituacao === 'prevista' || Boolean(despesaEditando?.compraCartaoId)
                }
                onChange={(e) => setDespParcelas(e.target.value)}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Tipo"
              value={despTipo}
              onChange={(e) => setDespTipo(e.target.value as TipoDespesa)}
            >
              <option value="variavel">Variável</option>
              <option value="fixa">Fixa</option>
            </Select>
            <Select
              label="Situação"
              value={despSituacao}
              onChange={(e) => setDespSituacao(e.target.value as SituacaoDespesa)}
            >
              <option value="realizada">Realizada</option>
              <option value="prevista">Prevista</option>
            </Select>
          </div>

          <Input
            label="Estabelecimento (opcional)"
            value={despEstab}
            onChange={(e) => setDespEstab(e.target.value)}
            placeholder="Ex.: Mercado Central"
          />

          {impactoMercado && (
            <div className="rounded-control border border-line-subtle bg-surface-canvas p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-ink-primary">
                  Impacto no limite de mercado
                </span>
                <Badge tone={impactoMercado.tom}>{impactoMercado.rotulo}</Badge>
              </div>
              <p className="tabular-money mt-1 text-ink-secondary">
                Novo total: {formatarMoedaBRL(impactoMercado.gastoCentavos)} (
                {impactoMercado.percentual}% do limite). Você pode confirmar mesmo se
                exceder.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={fecharModalDespesa}>
              Cancelar
            </Button>
            <Button type="submit">Salvar</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL NOVA RECEITA */}
      <Modal
        aberto={modalReceita}
        titulo="Cadastrar receita"
        onFechar={fecharModalReceita}
        temAlteracoesNaoSalvas={receitaAlterada}
      >
        <form onSubmit={salvarReceitaForm} className="space-y-3">
          <Input
            label="Descrição"
            required
            data-autofocus
            value={recDesc}
            onChange={(e) => setRecDesc(e.target.value)}
            placeholder="Ex.: Salário mensal ou Aulas de personal"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Origem"
              value={recOrigem}
              onChange={(e) => setRecOrigem(e.target.value as OrigemReceita)}
            >
              <option value="salario">
                Salário principal ({configuracao?.percentualReservaSalario ?? 10}%)
              </option>
              <option value="personal">
                Personal trainer ({configuracao?.percentualReservaPersonal ?? 30}%)
              </option>
              <option value="outra">Outra receita eventual</option>
            </Select>
            <Select
              label="Situação"
              value={recSituacao}
              onChange={(e) => setRecSituacao(e.target.value as SituacaoReceita)}
            >
              <option value="recebida">Recebida</option>
              <option value="prevista">Prevista</option>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <CampoDinheiro
              label="Valor (R$)"
              required
              value={recValor}
              onChange={setRecValor}
            />
            <Input
              label="Data"
              type="date"
              required
              value={recData}
              onChange={(e) => setRecData(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={fecharModalReceita}>
              Cancelar
            </Button>
            <Button type="submit">Salvar receita</Button>
          </div>
        </form>
      </Modal>

      <ConfirmacaoModal
        aberto={Boolean(receitaParaExcluir)}
        titulo="Excluir receita"
        descricao={
          receitaParaExcluir
            ? `Deseja excluir "${receitaParaExcluir.descricao}" (${formatarMoedaBRL(receitaParaExcluir.valorCentavos)})? A reserva obrigatória vinculada será removida consistentemente.`
            : ''
        }
        rotuloConfirmar="Excluir receita"
        onCancelar={() => setReceitaParaExcluir(null)}
        onConfirmar={async () => {
          if (!receitaParaExcluir) return;
          try {
            await excluirReceita(receitaParaExcluir.id);
            setReceitaParaExcluir(null);
            notificar('Receita excluída e reservas atualizadas.', 'info');
          } catch (err: unknown) {
            notificar(
              err instanceof Error ? err.message : 'Não foi possível excluir a receita.',
              'error'
            );
          }
        }}
      />
    </div>
  );
}
