import { sugerirCategoria, existeLancamentoSemelhante } from '@/domain/finance/sugestoes';
import { limiteCategoria } from '@/domain/finance/orcamentos';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, CreditCard, Star, X } from 'lucide-react';
import { useApp, type ModoLancamentoRapido } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CampoCategoria } from '@/components/ui/CampoCategoria';
import { CampoData } from '@/components/ui/CampoData';
import { CampoDinheiro } from '@/components/ui/CampoDinheiro';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { SeletorFormaPagamento } from '@/components/ui/SeletorFormaPagamento';
import {
  FORMAS_PAGAMENTO_OPCOES,
  validarTextoDinheiro,
} from '@/domain/finance/formHelpers';
import { useToast } from '@/components/ui/useToast';
import { criarCartao, registrarCompraCartao } from '@/data/repositories/cartaoRepository';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import { criarFavorito, excluirFavorito } from '@/data/repositories/favoritoRepository';
import {
  criarDespesaComRecorrencia,
  criarReceitaComRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import {
  dataPadraoCompetencia,
  estaNaEdicaoAtual,
  formatarCompetenciaBR,
  hojeCivil,
  referenciaCompetencia,
} from '@/domain/finance/date';
import { gerarPlanoParcelas } from '@/domain/finance/cartoes';
import { simularImpactoLimite } from '@/domain/finance/limites';
import { CATEGORIA_MERCADO_ID, separarMercadoMes } from '@/domain/finance/mercado';
import {
  calcularPercentualCentavos,
  MAX_PARCELAS_CARTAO,
  reaisParaCentavos,
  tentarConverterReaisParaCentavos,
} from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import type {
  FavoritoLancamento,
  FormaPagamento,
  OrigemReceita,
  SituacaoDespesa,
  SituacaoReceita,
  TipoDespesa,
} from '@/domain/types/finance';
import { FormularioAporte } from '@/features/investimentos/FormularioAporte';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

const STORAGE_ULTIMA_FORMA = 'ced_ultima_forma_pagamento_v1';

function lerUltimaFormaPagamento(): FormaPagamento {
  try {
    const salvo = localStorage.getItem(STORAGE_ULTIMA_FORMA);
    if (FORMAS_PAGAMENTO_OPCOES.some((f) => f.id === salvo)) {
      return salvo as FormaPagamento;
    }
  } catch {
    // storage indisponível
  }
  return 'pix';
}

function salvarUltimaFormaPagamento(forma: FormaPagamento): void {
  try {
    localStorage.setItem(STORAGE_ULTIMA_FORMA, forma);
  } catch {
    // ignora
  }
}

export function CentralLancamentoModal() {
  const {
    competencia,
    configuracao,
    lancamentoRapidoAberto,
    modoLancamentoRapido,
    prefillLancamento,
    fecharLancamentoRapido,
    setDestino,
  } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const [aporteAlterado, setAporteAlterado] = useState(false);
  const [modo, setModo] = useState<ModoLancamentoRapido>('despesa');
  const [valor, setValor] = useState('');
  const [categoriaId, setCategoriaId] = useState(CATEGORIA_MERCADO_ID);
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(() => dataPadraoCompetencia(competencia));
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>(() =>
    lerUltimaFormaPagamento()
  );
  const [cartaoId, setCartaoId] = useState('');
  const [parcelas, setParcelas] = useState('1');
  const [estabelecimento, setEstabelecimento] = useState('');
  const [tipoDespesa, setTipoDespesa] = useState<TipoDespesa>('variavel');
  const [situacaoDespesa, setSituacaoDespesa] = useState<SituacaoDespesa>('realizada');
  const [repetirTodoMes, setRepetirTodoMes] = useState(false);
  const [maisOpcoes, setMaisOpcoes] = useState(false);

  // Receita
  const [origemReceita, setOrigemReceita] = useState<OrigemReceita>('salario');
  const [situacaoReceita, setSituacaoReceita] = useState<SituacaoReceita>('recebida');

  // Cadastro rápido de cartão inline (sem perder dados digitados)
  const [criandoCartaoRapido, setCriandoCartaoRapido] = useState(false);
  const [novoCartaoNome, setNovoCartaoNome] = useState('');
  const [novoCartaoFechamento, setNovoCartaoFechamento] = useState('15');
  const [novoCartaoVencimento, setNovoCartaoVencimento] = useState('25');

  const [salvando, setSalvando] = useState(false);
  const [erroValor, setErroValor] = useState<string | undefined>(undefined);
  const salvandoRef = useRef(false);

  const categoriasAtivas = useMemo(
    () => dados.categorias.filter((c) => !c.arquivada),
    [dados.categorias]
  );

  const cartoesAtivos = useMemo(
    () => dados.cartoes.filter((c) => !c.arquivado),
    [dados.cartoes]
  );

  // Categorias mais usadas no histórico local (sem IA)
  const maisUsadasIds = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const d of dados.despesas) {
      contagem.set(d.categoriaId, (contagem.get(d.categoriaId) ?? 0) + 1);
    }
    return [...contagem.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [dados.despesas]);

  // Apenas sugere; seleção e salvamento permanecem manuais.
  const categoriaSugeridaId = useMemo(
    () =>
      modo === 'despesa'
        ? sugerirCategoria(dados.despesas, descricao, estabelecimento)
        : undefined,
    [dados.despesas, descricao, estabelecimento, modo]
  );
  const [duplicadoRevisao, setDuplicadoRevisao] = useState<string | null>(null);
  function inicializarEstado(modoInicial: ModoLancamentoRapido, usarPrefill: boolean) {
    setDuplicadoRevisao(null);
    const padraoData = dataPadraoCompetencia(competencia);
    const hoje = hojeCivil();
    const eFuturo = padraoData > hoje;

    setModo(modoInicial);
    setValor(
      usarPrefill && prefillLancamento?.valorTexto ? prefillLancamento.valorTexto : ''
    );
    setDescricao(
      usarPrefill && prefillLancamento?.descricao ? prefillLancamento.descricao : ''
    );
    setEstabelecimento(
      usarPrefill && prefillLancamento?.estabelecimento
        ? prefillLancamento.estabelecimento
        : ''
    );
    setData(padraoData);

    const catPadrao =
      usarPrefill && prefillLancamento?.categoriaId
        ? prefillLancamento.categoriaId
        : (maisUsadasIds[0] ?? categoriasAtivas[0]?.id ?? CATEGORIA_MERCADO_ID);
    setCategoriaId(catPadrao);

    const ultimaForma =
      usarPrefill && prefillLancamento?.formaPagamento
        ? prefillLancamento.formaPagamento
        : lerUltimaFormaPagamento();
    setFormaPagamento(ultimaForma);
    setCartaoId(cartoesAtivos[0]?.id ?? '');
    setParcelas('1');
    // Pré-seleciona apenas o tipo no guia, sem gravar dados.
    const tipoInicial =
      usarPrefill && modoInicial === 'despesa'
        ? prefillLancamento?.tipoDespesa
        : undefined;
    setTipoDespesa(tipoInicial ?? 'variavel');
    setSituacaoDespesa(eFuturo ? 'prevista' : 'realizada');
    setRepetirTodoMes(false);
    setMaisOpcoes(tipoInicial === 'fixa');
    setOrigemReceita('salario');
    setSituacaoReceita(eFuturo ? 'prevista' : 'recebida');
    setCriandoCartaoRapido(false);
    setNovoCartaoNome('');
    setErroValor(undefined);
  }

  useEffect(() => {
    if (lancamentoRapidoAberto) {
      inicializarEstado(modoLancamentoRapido, true);
      setAporteAlterado(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lancamentoRapidoAberto, modoLancamentoRapido, prefillLancamento]);

  // Sugere situação Prevista ao escolher data futura
  function alterarData(novaData: string) {
    setData(novaData);
    const hoje = hojeCivil();
    if (novaData > hoje) {
      setSituacaoDespesa('prevista');
      setSituacaoReceita('prevista');
    } else {
      setSituacaoDespesa('realizada');
      setSituacaoReceita('recebida');
    }
  }

  function trocarModo(novoModo: ModoLancamentoRapido) {
    setModo(novoModo);
    setErroValor(undefined);
  }

  // C05: Impacto no limite de mercado alinhado ao painel (usa competência da data do lançamento e separa realizadas de previstas)
  const competenciaLancamento = estaNaEdicaoAtual(data) ? data.slice(0, 7) : competencia;

  const limiteMercadoCentavos = useMemo(
    () => limiteCategoria(dados.orcamentos, competenciaLancamento, CATEGORIA_MERCADO_ID),
    [dados.orcamentos, competenciaLancamento]
  );

  const referenciaMercado = referenciaCompetencia(competenciaLancamento);
  const {
    realizadoCentavos: gastoMercadoRealizado,
    previstoCentavos: gastoMercadoPrevisto,
  } = useMemo(
    () => separarMercadoMes(dados.despesas, competenciaLancamento, referenciaMercado),
    [dados.despesas, competenciaLancamento, referenciaMercado]
  );

  const categoriaEfetiva = categoriaId;

  const impactoMercado = useMemo(() => {
    if (
      modo !== 'despesa' ||
      categoriaEfetiva !== CATEGORIA_MERCADO_ID ||
      limiteMercadoCentavos <= 0
    ) {
      return null;
    }
    const res = tentarConverterReaisParaCentavos(valor);
    if (!res.ok || res.centavos <= 0) return null;
    if (situacaoDespesa === 'realizada' && data <= referenciaMercado) {
      return {
        tipo: 'realizada' as const,
        avaliacao: simularImpactoLimite(
          gastoMercadoRealizado,
          res.centavos,
          limiteMercadoCentavos
        ),
        previstoTotal: gastoMercadoPrevisto,
      };
    }
    return {
      tipo: 'prevista' as const,
      avaliacao: simularImpactoLimite(
        gastoMercadoRealizado + gastoMercadoPrevisto,
        res.centavos,
        limiteMercadoCentavos
      ),
      realizadoAtual: gastoMercadoRealizado,
    };
  }, [
    modo,
    categoriaEfetiva,
    limiteMercadoCentavos,
    valor,
    situacaoDespesa,
    gastoMercadoRealizado,
    gastoMercadoPrevisto,
    data,
    referenciaMercado,
  ]);

  // Preserva a prévia de faturas do formulário antigo no lançamento centralizado.
  const previaParcelas = useMemo(() => {
    if (
      modo !== 'despesa' ||
      formaPagamento !== 'credito' ||
      situacaoDespesa !== 'realizada'
    )
      return [];
    const cartao = cartoesAtivos.find((c) => c.id === cartaoId);
    if (!cartao) return [];
    try {
      const centavos = reaisParaCentavos(valor);
      const qtd = Math.min(
        MAX_PARCELAS_CARTAO,
        Math.max(1, Number.parseInt(parcelas, 10) || 1)
      );
      return centavos > 0
        ? gerarPlanoParcelas(centavos, qtd, data, cartao.diaFechamento)
        : [];
    } catch {
      return [];
    }
  }, [
    modo,
    formaPagamento,
    situacaoDespesa,
    cartoesAtivos,
    cartaoId,
    valor,
    parcelas,
    data,
  ]);

  // Prévia de reserva obrigatória da receita (R40)
  const pctSalario = configuracao?.percentualReservaSalario ?? 10;
  const pctPersonal = configuracao?.percentualReservaPersonal ?? 30;
  const percentualAplicadoReceita =
    origemReceita === 'salario'
      ? pctSalario
      : origemReceita === 'personal'
        ? pctPersonal
        : 0;

  const previaReservaReceita = useMemo(() => {
    if (modo !== 'receita') return null;
    const res = tentarConverterReaisParaCentavos(valor);
    if (!res.ok || res.centavos <= 0) return null;
    const reserva = calcularPercentualCentavos(res.centavos, percentualAplicadoReceita);
    return {
      total: res.centavos,
      reserva,
      livre: res.centavos - reserva,
    };
  }, [modo, valor, percentualAplicadoReceita]);

  async function cadastrarCartaoInline() {
    if (!novoCartaoNome.trim()) {
      notificar('Informe o nome do cartão.', 'error');
      return;
    }
    try {
      const criado = await criarCartao({
        nome: novoCartaoNome.trim(),
        instituicao: 'Banco Inter',
        limiteBancarioCentavos: 0,
        limitePessoalCentavos: 0,
        diaFechamento: Number(novoCartaoFechamento) || 15,
        diaVencimento: Number(novoCartaoVencimento) || 25,
        cor: '#ea580c',
      });
      setCartaoId(criado.id);
      setCriandoCartaoRapido(false);
      setNovoCartaoNome('');
      notificar('Cartão cadastrado e selecionado.', 'success');
    } catch (err: unknown) {
      notificar(
        err instanceof Error ? err.message : 'Não foi possível cadastrar o cartão.',
        'error'
      );
    }
  }

  const favoritosDoModo = useMemo(
    () =>
      dados.favoritos.filter((f) =>
        modo === 'receita' ? f.tipo === 'receita' : f.tipo === 'despesa'
      ),
    [dados.favoritos, modo]
  );

  function aplicarFavorito(fav: FavoritoLancamento) {
    // R46 + C06: tocar em um favorito limpa campos incompatíveis/ausentes e apenas pré-preenche para revisão (nunca salva automaticamente).
    setValor(
      fav.valorSugeridoCentavos && fav.valorSugeridoCentavos > 0
        ? (fav.valorSugeridoCentavos / 100).toFixed(2).replace('.', ',')
        : ''
    );
    setDescricao(fav.descricao);
    setEstabelecimento(fav.tipo === 'despesa' ? (fav.estabelecimento ?? '') : '');
    setParcelas('1');
    setTipoDespesa('variavel');
    setSituacaoDespesa(data > hojeCivil() ? 'prevista' : 'realizada');
    setSituacaoReceita(data > hojeCivil() ? 'prevista' : 'recebida');
    setRepetirTodoMes(false);
    setCriandoCartaoRapido(false);
    setNovoCartaoNome('');

    if (fav.tipo === 'receita') {
      setModo('receita');
      setOrigemReceita(fav.origemReceita ?? 'outra');
      setCategoriaId(CATEGORIA_MERCADO_ID);
      setFormaPagamento('pix');
      setCartaoId('');
    } else {
      const catFav =
        fav.categoriaId ??
        maisUsadasIds[0] ??
        categoriasAtivas[0]?.id ??
        CATEGORIA_MERCADO_ID;
      const formaFav = fav.formaPagamento ?? lerUltimaFormaPagamento();
      setModo('despesa');
      setCategoriaId(catFav);
      setFormaPagamento(formaFav);
      setCartaoId(formaFav === 'credito' ? (cartoesAtivos[0]?.id ?? '') : '');
      setOrigemReceita('salario');
    }
    setErroValor(undefined);
  }

  async function salvarComoFavorito() {
    const catAtual = categoriasAtivas.find((c) => c.id === categoriaEfetiva);
    const descFav =
      descricao.trim() ||
      (modo === 'receita'
        ? origemReceita === 'salario'
          ? 'Salário'
          : 'Recebimento personal'
        : (catAtual?.nome ?? ''));
    if (!descFav) {
      notificar('Informe ao menos uma descrição ou categoria para favoritar.', 'error');
      return;
    }
    const resVal = valor.trim() ? tentarConverterReaisParaCentavos(valor) : null;
    try {
      await criarFavorito({
        tipo: modo === 'receita' ? 'receita' : 'despesa',
        descricao: descFav,
        categoriaId: modo === 'receita' ? undefined : categoriaEfetiva,
        valorSugeridoCentavos:
          resVal?.ok && resVal.centavos > 0 ? resVal.centavos : undefined,
        formaPagamento: modo === 'receita' ? undefined : formaPagamento,
        estabelecimento:
          modo === 'receita' ? undefined : estabelecimento.trim() || undefined,
        origemReceita: modo === 'receita' ? origemReceita : undefined,
      });
      notificar(`"${descFav}" salvo nos favoritos.`, 'success');
    } catch (err: unknown) {
      notificar(
        err instanceof Error ? err.message : 'Não foi possível salvar favorito.',
        'error'
      );
    }
  }

  async function executarSalvamento(continuarNovo: boolean) {
    if (salvandoRef.current || modo === 'investir') return;

    const erroVal = validarTextoDinheiro(valor, {
      obrigatorio: true,
      permitirZero: false,
    });
    if (erroVal) {
      setErroValor(erroVal);
      return;
    }
    if (!estaNaEdicaoAtual(data)) {
      notificar('A data deve ser igual ou posterior a 01/01/2027.', 'error');
      return;
    }

    salvandoRef.current = true;
    setSalvando(true);
    setErroValor(undefined);

    try {
      const valorCentavos = reaisParaCentavos(valor);
      const descFinal =
        descricao.trim() ||
        (modo === 'receita'
          ? origemReceita === 'salario'
            ? 'Salário'
            : origemReceita === 'personal'
              ? 'Recebimento personal'
              : 'Receita'
          : (categoriasAtivas.find((c) => c.id === categoriaEfetiva)?.nome ?? 'Despesa'));
      const candidato = {
        modo,
        descricao: descFinal,
        valor: valorCentavos,
        data,
        categoriaId: categoriaEfetiva,
        forma: formaPagamento,
        cartaoId: formaPagamento === 'credito' ? cartaoId : undefined,
        origem: origemReceita,
      };
      const assinatura = JSON.stringify(candidato);
      if (
        existeLancamentoSemelhante(dados, candidato) &&
        duplicadoRevisao !== assinatura
      ) {
        setDuplicadoRevisao(assinatura);
        notificar(
          'Já existe lançamento semelhante. Revise e confirme se é uma nova operação.',
          'info'
        );
        return;
      }
      setDuplicadoRevisao(null);

      if (modo === 'receita') {
        const descricaoFinal =
          descricao.trim() ||
          (origemReceita === 'salario'
            ? 'Salário'
            : origemReceita === 'personal'
              ? 'Recebimento personal'
              : 'Receita');

        if (repetirTodoMes) {
          await criarReceitaComRecorrencia({
            descricao: descricaoFinal,
            origem: origemReceita,
            valorCentavos,
            dataPrevista: data,
            dataRecebimento: situacaoReceita === 'recebida' ? data : undefined,
            situacao: situacaoReceita,
          });
        } else {
          await criarReceita({
            descricao: descricaoFinal,
            origem: origemReceita,
            valorCentavos,
            dataPrevista: data,
            dataRecebimento: situacaoReceita === 'recebida' ? data : undefined,
            situacao: situacaoReceita,
          });
        }

        notificar('Receita registrada com sucesso.', 'success');
      } else {
        const categoriaObj = categoriasAtivas.find((c) => c.id === categoriaEfetiva);
        const descricaoFinal = descricao.trim() || categoriaObj?.nome || 'Despesa';

        salvarUltimaFormaPagamento(formaPagamento);

        if (formaPagamento === 'credito' && situacaoDespesa === 'realizada') {
          if (!cartaoId) {
            throw new Error(
              'Selecione ou cadastre um cartão para registrar compra realizada no crédito.'
            );
          }
          const qtdParcelas = Math.min(
            MAX_PARCELAS_CARTAO,
            Math.max(1, Number.parseInt(parcelas, 10) || 1)
          );
          await registrarCompraCartao({
            cartaoId,
            descricao: descricaoFinal,
            valorTotalCentavos: valorCentavos,
            quantidadeParcelas: qtdParcelas,
            dataCompra: data,
            categoriaId: categoriaEfetiva,
            estabelecimento: estabelecimento.trim() || undefined,
          });
        } else if (repetirTodoMes && formaPagamento !== 'credito') {
          await criarDespesaComRecorrencia({
            descricao: descricaoFinal,
            valorCentavos,
            categoriaId: categoriaEfetiva,
            data,
            formaPagamento,
            estabelecimento: estabelecimento.trim() || undefined,
            tipo: tipoDespesa,
            situacao: situacaoDespesa,
          });
        } else {
          await criarDespesa({
            descricao: descricaoFinal,
            valorCentavos,
            categoriaId: categoriaEfetiva,
            data,
            formaPagamento,
            cartaoId: formaPagamento === 'credito' && cartaoId ? cartaoId : undefined,
            estabelecimento: estabelecimento.trim() || undefined,
            tipo: tipoDespesa,
            situacao: situacaoDespesa,
          });
        }

        notificar('Despesa registrada com sucesso.', 'success');
      }

      if (continuarNovo) {
        inicializarEstado(modo, false);
      } else {
        fecharLancamentoRapido();
      }
    } catch (err: unknown) {
      notificar(
        err instanceof Error ? err.message : 'Não foi possível salvar o lançamento.',
        'error'
      );
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  const temAlteracoes = Boolean(
    valor.trim() || descricao.trim() || estabelecimento.trim() || aporteAlterado
  );

  return (
    <Modal
      aberto={lancamentoRapidoAberto}
      titulo="Novo lançamento"
      onFechar={fecharLancamentoRapido}
      temAlteracoesNaoSalvas={temAlteracoes}
    >
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-control border border-line-subtle bg-surface-canvas p-1">
        {(
          [
            { id: 'despesa', rotulo: 'Despesa' },
            { id: 'receita', rotulo: 'Receita' },
            { id: 'investir', rotulo: 'Investir' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={modo === tab.id}
            onClick={() => trocarModo(tab.id)}
            className={`min-h-[40px] rounded-control text-xs font-semibold transition-colors sm:text-sm ${
              modo === tab.id
                ? 'bg-accent text-white shadow-sm'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            {tab.rotulo}
          </button>
        ))}
      </div>

      {/* Preserva o rascunho de aporte ao alternar os tipos de lançamento. */}
      <FormularioAporte
        visivel={modo === 'investir'}
        investimentos={dados.investimentos}
        onConcluido={fecharLancamentoRapido}
        onAlteracao={setAporteAlterado}
        onCadastrarCdb={() => {
          fecharLancamentoRapido();
          setDestino('investimentos');
        }}
      />

      {modo !== 'investir' && favoritosDoModo.length > 0 && (
        <div className="mb-3 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Favoritos (toque para preencher)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {favoritosDoModo.map((fav) => (
              <div
                key={fav.id}
                className="inline-flex items-center rounded-full border border-line-subtle bg-surface-canvas text-xs"
              >
                <button
                  type="button"
                  onClick={() => aplicarFavorito(fav)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 px-3 font-medium text-ink-primary hover:text-accent"
                >
                  <Star className="h-3 w-3 text-semantic-warning" aria-hidden="true" />
                  <span>{fav.descricao}</span>
                  {fav.valorSugeridoCentavos ? (
                    <span className="tabular-money text-ink-muted">
                      {formatarMoedaBRL(fav.valorSugeridoCentavos)}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label={`Remover favorito ${fav.descricao}`}
                  onClick={() => void excluirFavorito(fav.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:text-semantic-danger"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {modo !== 'investir' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executarSalvamento(false);
          }}
          className="space-y-4"
        >
          {/* 1. Valor como primeiro campo */}
          <CampoDinheiro
            label="Valor"
            required
            destaque
            autoFoco
            value={valor}
            onChange={(v) => {
              setValor(v);
              if (erroValor) setErroValor(undefined);
            }}
            error={erroValor}
          />

          {duplicadoRevisao && (
            <div
              role="alert"
              className="rounded-control border border-semantic-warning/40 p-3 text-sm"
            >
              Possível lançamento duplicado. Confira os dados; pressione Salvar novamente
              somente se for uma nova operação.
            </div>
          )}
          {/* 2. Campos específicos por modo */}
          {modo !== 'receita' ? (
            <>
              {modo === 'despesa' && (
                <CampoCategoria
                  categorias={categoriasAtivas}
                  value={categoriaId}
                  onChange={setCategoriaId}
                  maisUsadasIds={maisUsadasIds}
                  sugestaoId={categoriaSugeridaId}
                />
              )}

              <Input
                label="Descrição (opcional)"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Opcional — usa o nome da categoria se vazio"
              />

              <CampoData value={data} onChange={alterarData} />

              <SeletorFormaPagamento
                value={formaPagamento}
                onChange={(novaForma) => {
                  setFormaPagamento(novaForma);
                  if (novaForma === 'credito' && !cartaoId && cartoesAtivos[0]) {
                    setCartaoId(cartoesAtivos[0].id);
                  }
                }}
              />

              {formaPagamento === 'credito' && (
                <div className="rounded-control border border-line-subtle bg-surface-canvas p-3 space-y-3">
                  {cartoesAtivos.length === 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-ink-secondary">
                          Nenhum cartão cadastrado ainda.
                        </p>
                        {!criandoCartaoRapido && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setCriandoCartaoRapido(true)}
                          >
                            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                            Cadastrar cartão
                          </Button>
                        )}
                      </div>
                      {criandoCartaoRapido && (
                        <div className="space-y-2 border-t border-line-subtle pt-2">
                          <Input
                            label="Nome do cartão"
                            value={novoCartaoNome}
                            onChange={(e) => setNovoCartaoNome(e.target.value)}
                            placeholder="Ex.: Inter Mastercard"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <Input
                              label="Dia fechamento"
                              type="number"
                              min={1}
                              max={31}
                              value={novoCartaoFechamento}
                              onChange={(e) => setNovoCartaoFechamento(e.target.value)}
                            />
                            <Input
                              label="Dia vencimento"
                              type="number"
                              min={1}
                              max={31}
                              value={novoCartaoVencimento}
                              onChange={(e) => setNovoCartaoVencimento(e.target.value)}
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setCriandoCartaoRapido(false)}
                            >
                              Cancelar
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => void cadastrarCartaoInline()}
                            >
                              Salvar cartão
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Cartão"
                        value={cartaoId}
                        onChange={(e) => setCartaoId(e.target.value)}
                      >
                        <option value="">Sem vínculo de cartão</option>
                        {cartoesAtivos.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                      </Select>
                      <Input
                        label="Parcelas"
                        type="number"
                        min={1}
                        max={MAX_PARCELAS_CARTAO}
                        disabled={situacaoDespesa === 'prevista'}
                        value={parcelas}
                        onChange={(e) => setParcelas(e.target.value)}
                      />
                    </div>
                  )}
                  {situacaoDespesa === 'prevista' && (
                    <p className="text-xs text-semantic-warning">
                      Situação Prevista: será salva como previsão sem lançar na fatura até
                      ser confirmada como paga.
                    </p>
                  )}
                </div>
              )}

              {previaParcelas.length > 0 && (
                <div className="rounded-control border border-line-subtle bg-surface-canvas p-3 text-xs">
                  <p className="font-medium text-ink-primary">
                    Impacto estimado nas próximas faturas ({previaParcelas.length}x):
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {previaParcelas.slice(0, 6).map((p) => (
                      <span
                        key={p.numeroParcela}
                        className="tabular-money rounded-pill bg-surface-secondary px-2 py-0.5 text-ink-primary"
                      >
                        {p.competencia}: {formatarMoedaBRL(p.valorCentavos)}
                      </span>
                    ))}
                    {previaParcelas.length > 6 && (
                      <span className="text-ink-muted">
                        +{previaParcelas.length - 6} parcelas
                      </span>
                    )}
                  </div>
                </div>
              )}

              {impactoMercado && (
                <div className="rounded-control border border-line-subtle bg-surface-canvas p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink-primary">
                      {impactoMercado.tipo === 'realizada'
                        ? `Limite realizado de mercado (${formatarCompetenciaBR(competenciaLancamento)})`
                        : `Projeção de mercado com previstas (${formatarCompetenciaBR(competenciaLancamento)})`}
                    </span>
                    <Badge tone={impactoMercado.avaliacao.tom}>
                      {impactoMercado.avaliacao.rotulo}
                    </Badge>
                  </div>
                  <p className="tabular-money mt-1 text-ink-secondary">
                    {impactoMercado.tipo === 'realizada' ? (
                      <>
                        Total realizado:{' '}
                        {formatarMoedaBRL(impactoMercado.avaliacao.gastoCentavos)} (
                        {impactoMercado.avaliacao.percentual}% do limite).
                        {impactoMercado.previstoTotal > 0
                          ? ` Previstas à parte: ${formatarMoedaBRL(impactoMercado.previstoTotal)}.`
                          : ''}
                      </>
                    ) : (
                      <>
                        Realizado atual: {formatarMoedaBRL(impactoMercado.realizadoAtual)}{' '}
                        · Projetado com previstas:{' '}
                        {formatarMoedaBRL(impactoMercado.avaliacao.gastoCentavos)} (
                        {impactoMercado.avaliacao.percentual}% do limite).
                      </>
                    )}
                  </p>
                </div>
              )}

              {/* Opções avançadas recolhidas por padrão (R39) */}
              <div className="border-t border-line-subtle pt-2">
                <button
                  type="button"
                  aria-expanded={maisOpcoes}
                  onClick={() => setMaisOpcoes((v) => !v)}
                  className="flex min-h-[40px] w-full items-center justify-between text-xs font-medium text-ink-secondary hover:text-ink-primary"
                >
                  <span>
                    Mais opções{' '}
                    <span className="font-normal">(situação, repetir e detalhes)</span>
                  </span>
                  {maisOpcoes ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {maisOpcoes && (
                  <div className="mt-2 space-y-3 rounded-control bg-surface-canvas p-3">
                    <Input
                      label="Estabelecimento (opcional)"
                      value={estabelecimento}
                      onChange={(e) => setEstabelecimento(e.target.value)}
                      placeholder="Ex.: Mercado Central"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Tipo"
                        value={tipoDespesa}
                        onChange={(e) => setTipoDespesa(e.target.value as TipoDespesa)}
                      >
                        <option value="variavel">Variável</option>
                        <option value="fixa">Fixa</option>
                      </Select>
                      <Select
                        label="Situação"
                        value={situacaoDespesa}
                        onChange={(e) =>
                          setSituacaoDespesa(e.target.value as SituacaoDespesa)
                        }
                      >
                        <option value="realizada">Paga</option>
                        <option value="prevista">Prevista</option>
                      </Select>
                    </div>
                    <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-medium text-ink-primary">
                      <input
                        type="checkbox"
                        checked={repetirTodoMes}
                        onChange={(e) => setRepetirTodoMes(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--accent)]"
                      />
                      Repetir todo mês automaticamente
                    </label>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Origem"
                  value={origemReceita}
                  onChange={(e) => setOrigemReceita(e.target.value as OrigemReceita)}
                >
                  <option value="salario">Salário principal ({pctSalario}%)</option>
                  <option value="personal">Personal trainer ({pctPersonal}%)</option>
                  <option value="outra">Outra receita (0%)</option>
                </Select>
                <Select
                  label="Situação"
                  value={situacaoReceita}
                  onChange={(e) => setSituacaoReceita(e.target.value as SituacaoReceita)}
                >
                  <option value="recebida">Recebida</option>
                  <option value="prevista">Prevista</option>
                </Select>
              </div>

              {previaReservaReceita && (
                <div className="rounded-control border border-accent/25 bg-accent/5 p-3 text-xs">
                  <p className="font-medium text-ink-primary">
                    Prévia automática da reserva ({percentualAplicadoReceita}%)
                  </p>
                  <p className="tabular-money mt-1 text-ink-secondary">
                    Reserva obrigatória:{' '}
                    <strong className="text-accent">
                      {formatarMoedaBRL(previaReservaReceita.reserva)}
                    </strong>{' '}
                    · Saldo livre:{' '}
                    <strong className="text-semantic-positive">
                      {formatarMoedaBRL(previaReservaReceita.livre)}
                    </strong>
                  </p>
                </div>
              )}

              <Input
                label="Descrição (opcional)"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex.: Salário mensal ou Aulas de personal"
              />

              <CampoData value={data} onChange={alterarData} />

              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-medium text-ink-primary">
                <input
                  type="checkbox"
                  checked={repetirTodoMes}
                  onChange={(e) => setRepetirTodoMes(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                Repetir todo mês automaticamente
              </label>
            </>
          )}

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-surface-elevated py-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={salvando}
              onClick={() => void salvarComoFavorito()}
            >
              <Star className="h-3.5 w-3.5" aria-hidden="true" />
              Favoritar
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                disabled={salvando}
                onClick={() => void executarSalvamento(true)}
              >
                Salvar e novo
              </Button>
              <Button type="submit" disabled={salvando} className="min-w-[92px]">
                {salvando ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
