import { useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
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
  excluirAluno,
  excluirReceita,
  salvarAluno,
} from '@/data/repositories/receitaRepository';
import { formatarDataBR, diaDecorridoCompetencia } from '@/domain/finance/date';
import { simularImpactoLimite } from '@/domain/finance/limites';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import { formatarMoedaBRL, reaisParaCentavos } from '@/domain/finance/money';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import type {
  Despesa,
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
  const { competencia } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const [aba, setAba] = useState<AbaRegistros>('despesas');
  const [busca, setBusca] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('todas');

  // Modais
  const [modalDespesa, setModalDespesa] = useState(false);
  const [despesaEditando, setDespesaEditando] = useState<Despesa | null>(null);
  const [modalReceita, setModalReceita] = useState(false);
  const [modalAluno, setModalAluno] = useState(false);

  // Formulário Despesa
  const [despDesc, setDespDesc] = useState('');
  const [despValor, setDespValor] = useState('');
  const [despCategoria, setDespCategoria] = useState(CATEGORIA_MERCADO_ID);
  const [despData, setDespData] = useState(`${competencia}-05`);
  const [despForma, setDespForma] = useState<FormaPagamento>('pix');
  const [despCartao, setDespCartao] = useState('');
  const [despParcelas, setDespParcelas] = useState('1');
  const [despEstab, setDespEstab] = useState('');
  const [despTipo, setDespTipo] = useState<TipoDespesa>('variavel');
  const [despSituacao, setDespSituacao] = useState<SituacaoDespesa>('realizada');

  // Formulário Receita
  const [recDesc, setRecDesc] = useState('');
  const [recOrigem, setRecOrigem] = useState<OrigemReceita>('salario');
  const [recAlunoId, setRecAlunoId] = useState('');
  const [recValor, setRecValor] = useState('');
  const [recData, setRecData] = useState(`${competencia}-05`);
  const [recSituacao, setRecSituacao] = useState<SituacaoReceita>('recebida');

  // Formulário Aluno e Limite de Mercado
  const [alunoNome, setAlunoNome] = useState('');
  const [alunoValor, setAlunoValor] = useState('');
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
        .filter((d) => d.competencia === competencia)
        .filter((d) =>
          filtroCategoria === 'todas' ? true : d.categoriaId === filtroCategoria
        )
        .filter((d) => {
          if (!busca.trim()) return true;
          const q = busca.toLowerCase();
          return (
            d.descricao.toLowerCase().includes(q) ||
            (d.estabelecimento?.toLowerCase().includes(q) ?? false)
          );
        })
        .sort((a, b) => b.data.localeCompare(a.data)),
    [dados.despesas, competencia, filtroCategoria, busca]
  );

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

  // Simulação pré-confirmação de impacto no limite de mercado
  const impactoMercado = useMemo(() => {
    if (despCategoria !== CATEGORIA_MERCADO_ID || limiteMercadoCentavos <= 0) return null;
    try {
      const centavos = reaisParaCentavos(despValor || '0');
      if (centavos <= 0) return null;
      return simularImpactoLimite(
        analiseMercado.avaliacao.gastoCentavos,
        centavos,
        limiteMercadoCentavos
      );
    } catch {
      return null;
    }
  }, [
    despCategoria,
    despValor,
    analiseMercado.avaliacao.gastoCentavos,
    limiteMercadoCentavos,
  ]);

  async function salvarDespesa(e: React.FormEvent) {
    e.preventDefault();
    try {
      const valorCentavos = reaisParaCentavos(despValor);
      if (!despDesc.trim() || valorCentavos <= 0) {
        notificar('Informe descrição e valor válido.', 'error');
        return;
      }

      if (despesaEditando) {
        await atualizarDespesa({
          ...despesaEditando,
          descricao: despDesc.trim(),
          valorCentavos,
          categoriaId: despCategoria,
          data: despData,
          formaPagamento: despForma,
          estabelecimento: despEstab.trim() || undefined,
          tipo: despTipo,
          situacao: despSituacao,
        });
        setDespesaEditando(null);
      } else if (despForma === 'credito' && despCartao) {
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
          estabelecimento: despEstab || undefined,
          tipo: despTipo,
          situacao: despSituacao,
        });
      }

      setModalDespesa(false);
      setDespDesc('');
      setDespValor('');
      setDespEstab('');
      setDespParcelas('1');
      notificar('Despesa registrada com sucesso.', 'success');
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
        alunoId: recOrigem === 'personal' && recAlunoId ? recAlunoId : undefined,
        valorCentavos,
        dataPrevista: recData,
        dataRecebimento: recSituacao === 'recebida' ? recData : undefined,
        situacao: recSituacao,
      });

      setModalReceita(false);
      setRecDesc('');
      setRecValor('');
      notificar('Receita registrada com sucesso.', 'success');
    } catch (err: unknown) {
      notificar(err instanceof Error ? err.message : 'Erro ao salvar receita.', 'error');
    }
  }

  async function salvarAlunoForm(e: React.FormEvent) {
    e.preventDefault();
    if (!alunoNome.trim()) return;
    const valor = alunoValor.trim() ? reaisParaCentavos(alunoValor) : undefined;
    await salvarAluno(alunoNome, valor);
    setAlunoNome('');
    setAlunoValor('');
    setModalAluno(false);
    notificar('Aluno cadastrado para controle financeiro.', 'success');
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
              <Button variant="secondary" onClick={() => setModalAluno(true)}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Alunos ({dados.alunos.length})
              </Button>
              <Button
                onClick={() => {
                  setRecData(`${competencia}-05`);
                  setModalReceita(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova receita
              </Button>
            </>
          ) : (
            <Button
              onClick={() => {
                setDespesaEditando(null);
                setDespData(`${competencia}-05`);
                if (aba === 'mercado') setDespCategoria(CATEGORIA_MERCADO_ID);
                setModalDespesa(true);
              }}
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
          <Card>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="relative">
                <Input
                  label="Pesquisar descrição ou estabelecimento"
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
          </Card>

          {despesasMes.length === 0 ? (
            <EmptyState
              icone={<Search className="h-6 w-6" aria-hidden="true" />}
              titulo="Nenhuma despesa nesta competência"
              descricao="Registre suas compras e contas reais para acompanhar limites, mercado e cartões."
              acao={
                <Button onClick={() => setModalDespesa(true)}>
                  Registrar primeira despesa
                </Button>
              }
            />
          ) : (
            <Card className="divide-y divide-line-subtle p-0">
              {despesasMes.map((desp) => {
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
                        <Badge tone={desp.situacao === 'realizada' ? 'info' : 'warning'}>
                          {desp.situacao === 'realizada' ? 'Realizada' : 'Prevista'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        {formatarDataBR(desp.data)} · {desp.formaPagamento.toUpperCase()}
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
                        onClick={() => {
                          setDespesaEditando(desp);
                          setDespDesc(desp.descricao);
                          setDespValor(
                            (desp.valorCentavos / 100).toFixed(2).replace('.', ',')
                          );
                          setDespCategoria(desp.categoriaId);
                          setDespData(desp.data);
                          setDespForma(desp.formaPagamento);
                          setDespEstab(desp.estabelecimento ?? '');
                          setDespTipo(desp.tipo);
                          setDespSituacao(desp.situacao);
                          setModalDespesa(true);
                        }}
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
                                onClick: () => void restaurarDespesaExcluida(removida),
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
            </Card>
          )}
        </div>
      )}

      {/* ABA RECEITAS */}
      {aba === 'receitas' && (
        <ReceitasTab
          receitasMes={receitasMes}
          resumoReceitas={resumoReceitas}
          onNovaReceita={() => setModalReceita(true)}
          onConfirmarRecebimento={async (rec) => {
            await confirmarRecebimentoReceita(rec.id, rec.dataPrevista);
            notificar('Recebimento confirmado e reserva calculada.', 'success');
          }}
          onExcluirReceita={async (rec) => {
            await excluirReceita(rec.id);
            notificar('Receita excluída.', 'info');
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
        onFechar={() => setModalDespesa(false)}
      >
        <form onSubmit={salvarDespesa} className="space-y-3">
          <Input
            label="Descrição"
            required
            value={despDesc}
            onChange={(e) => setDespDesc(e.target.value)}
            placeholder="Ex.: Supermercado da semana"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor (R$)"
              required
              value={despValor}
              onChange={(e) => setDespValor(e.target.value)}
              placeholder="0,00"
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
            <Button variant="secondary" onClick={() => setModalDespesa(false)}>
              Cancelar
            </Button>
            <Button type="submit">Confirmar despesa</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL NOVA RECEITA */}
      <Modal
        aberto={modalReceita}
        titulo="Cadastrar receita"
        onFechar={() => setModalReceita(false)}
      >
        <form onSubmit={salvarReceitaForm} className="space-y-3">
          <Input
            label="Descrição"
            required
            value={recDesc}
            onChange={(e) => setRecDesc(e.target.value)}
            placeholder="Ex.: Salário mensal ou Mensalidade aluno"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Origem"
              value={recOrigem}
              onChange={(e) => setRecOrigem(e.target.value as OrigemReceita)}
            >
              <option value="salario">Salário principal (10%)</option>
              <option value="personal">Personal trainer (30%)</option>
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

          {recOrigem === 'personal' && dados.alunos.length > 0 && (
            <Select
              label="Aluno (opcional)"
              value={recAlunoId}
              onChange={(e) => setRecAlunoId(e.target.value)}
            >
              <option value="">Selecionar aluno...</option>
              {dados.alunos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </Select>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor (R$)"
              required
              value={recValor}
              onChange={(e) => setRecValor(e.target.value)}
              placeholder="0,00"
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
            <Button variant="secondary" onClick={() => setModalReceita(false)}>
              Cancelar
            </Button>
            <Button type="submit">Salvar receita</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL ALUNOS SIMPLIFICADO */}
      <Modal
        aberto={modalAluno}
        titulo="Alunos (controle financeiro simplificado)"
        onFechar={() => setModalAluno(false)}
      >
        <form onSubmit={salvarAlunoForm} className="space-y-3">
          <Input
            label="Nome do aluno"
            required
            value={alunoNome}
            onChange={(e) => setAlunoNome(e.target.value)}
            placeholder="Ex.: Carlos Silva"
          />
          <Input
            label="Mensalidade padrão (R$, opcional)"
            value={alunoValor}
            onChange={(e) => setAlunoValor(e.target.value)}
            placeholder="500,00"
          />
          <Button type="submit" className="w-full">
            Adicionar aluno
          </Button>
        </form>

        {dados.alunos.length > 0 && (
          <ul className="mt-4 divide-y divide-line-subtle border-t border-line-subtle pt-2">
            {dados.alunos.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {a.nome}
                  {a.valorMensalPadraoCentavos
                    ? ` · ${formatarMoedaBRL(a.valorMensalPadraoCentavos)}`
                    : ''}
                </span>
                <button
                  type="button"
                  aria-label={`Remover ${a.nome}`}
                  onClick={() => void excluirAluno(a.id)}
                  className="text-xs text-semantic-danger hover:underline"
                >
                  Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
