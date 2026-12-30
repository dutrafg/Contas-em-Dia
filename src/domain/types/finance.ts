/** Valor monetário sempre representado em centavos inteiros (ex.: R$ 10,50 = 1050). */
export type Centavos = number;

/** Data civil local no formato YYYY-MM-DD, sem horário/UTC para evitar deslocamento de dia. */
export type DataISO = string;

/** Competência mensal no formato YYYY-MM (ex.: 2027-01). */
export type CompetenciaMensal = string;

export type TemaPreferido = 'auto' | 'light' | 'dark';

export type OrigemReceita = 'salario' | 'personal' | 'outra';

export type SituacaoReceita = 'prevista' | 'recebida';

export type FormaPagamento =
  'pix' | 'dinheiro' | 'debito' | 'credito' | 'boleto' | 'transferencia';

export type SituacaoDespesa = 'prevista' | 'realizada';

export type TipoDespesa = 'fixa' | 'variavel';

export type SituacaoFatura = 'aberta' | 'fechada' | 'paga' | 'parcial';

export interface Categoria {
  id: string;
  nome: string;
  subcategorias: string[];
  icone: string;
  cor: string;
  ordem: number;
  arquivada: boolean;
  padrao: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface AlunoSimplificado {
  id: string;
  nome: string;
  ativo: boolean;
  valorMensalPadraoCentavos?: Centavos;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Receita {
  id: string;
  descricao: string;
  origem: OrigemReceita;
  alunoId?: string;
  valorCentavos: Centavos;
  dataPrevista: DataISO;
  dataRecebimento?: DataISO;
  competencia: CompetenciaMensal;
  situacao: SituacaoReceita;
  /** Percentual preservado no registro para não alterar histórico em mudanças futuras. */
  percentualReservaAplicado: number;
  valorReservadoCentavos: Centavos;
  recorrenciaId?: string;
  observacoes?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Despesa {
  id: string;
  descricao: string;
  valorCentavos: Centavos;
  categoriaId: string;
  subcategoria?: string;
  data: DataISO;
  competencia: CompetenciaMensal;
  formaPagamento: FormaPagamento;
  estabelecimento?: string;
  cartaoId?: string;
  compraCartaoId?: string;
  tipo: TipoDespesa;
  situacao: SituacaoDespesa;
  recorrenciaId?: string;
  observacoes?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Cartao {
  id: string;
  nome: string;
  instituicao: string;
  limiteBancarioCentavos: Centavos;
  limitePessoalCentavos: Centavos;
  diaFechamento: number;
  diaVencimento: number;
  cor: string;
  arquivado: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface EventoCompraCartao {
  id: string;
  tipo: 'estorno_parcial' | 'estorno_total' | 'edicao_valor' | 'edicao_metadados';
  data: DataISO;
  valorCentavos?: Centavos;
  valorAnteriorCentavos?: Centavos;
  observacao?: string;
  registradoEm: string;
}

export interface CompraCartao {
  id: string;
  cartaoId: string;
  descricao: string;
  valorTotalCentavos: Centavos;
  quantidadeParcelas: number;
  dataCompra: DataISO;
  categoriaId: string;
  subcategoria?: string;
  estabelecimento?: string;
  estornada: boolean;
  valorEstornadoCentavos?: Centavos;
  observacoes?: string;
  historicoEventos?: EventoCompraCartao[];
  criadoEm: string;
  atualizadoEm: string;
}

export interface ParcelaCartao {
  id: string;
  compraCartaoId: string;
  cartaoId: string;
  faturaId: string;
  numeroParcela: number;
  totalParcelas: number;
  valorCentavos: Centavos;
  valorEstornadoCentavos?: Centavos;
  competencia: CompetenciaMensal;
  antecipada: boolean;
  estornada: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Fatura {
  id: string;
  cartaoId: string;
  competencia: CompetenciaMensal;
  dataFechamento: DataISO;
  dataVencimento: DataISO;
  situacao: SituacaoFatura;
  valorPagoCentavos: Centavos;
  creditoExcedenteCentavos?: Centavos;
  criadoEm: string;
  atualizadoEm: string;
}

export interface PagamentoFatura {
  id: string;
  faturaId: string;
  cartaoId: string;
  dataPagamento: DataISO;
  valorCentavos: Centavos;
  formaPagamento: Exclude<FormaPagamento, 'credito'>;
  observacoes?: string;
  criadoEm: string;
}

export interface Orcamento {
  id: string;
  chaveUnica?: string;
  competencia: CompetenciaMensal;
  escopo: 'mercado' | 'cartoes_total' | 'cartao' | 'categoria';
  referenciaId?: string;
  limiteCentavos: Centavos;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Reserva {
  id: string;
  receitaId: string;
  origem: OrigemReceita;
  competencia: CompetenciaMensal;
  percentualAplicado: number;
  valorObrigatorioCentavos: Centavos;
  situacao: 'pendente' | 'parcial' | 'cumprida';
  criadoEm: string;
  atualizadoEm: string;
}

export interface Aporte {
  id: string;
  investimentoId: string;
  reservaId?: string;
  data: DataISO;
  competencia: CompetenciaMensal;
  valorCentavos: Centavos;
  origemRecurso: 'reserva_salario' | 'reserva_personal' | 'extra';
  observacoes?: string;
  criadoEm: string;
}

export type NaturezaSaldoBanco = 'bruto' | 'liquido';

export interface ConciliacaoSaldoBanco {
  id: string;
  dataSaldoInformado: DataISO;
  valorCentavos: Centavos;
  natureza: NaturezaSaldoBanco;
  registradoEm: string;
}

export interface PontoTaxaCdi {
  data: DataISO;
  taxaAnualPercentual?: number;
  taxaDiariaPercentual?: number;
}

export interface Investimento {
  id: string;
  nome: string;
  instituicao: string;
  tipo: 'cdb_cdi';
  percentualCdi: number;
  dataInicio: DataISO;
  dataVencimento?: DataISO;
  liquidez: 'diaria' | 'no_vencimento';
  saldoInformadoBancoCentavos?: Centavos;
  dataSaldoInformado?: DataISO;
  naturezaSaldoInformado?: NaturezaSaldoBanco;
  historicoConciliacoes?: ConciliacaoSaldoBanco[];
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Resgate {
  id: string;
  investimentoId: string;
  data: DataISO;
  competencia: CompetenciaMensal;
  valorBrutoCentavos: Centavos;
  irCentavos?: Centavos;
  iofCentavos?: Centavos;
  valorLiquidoCentavos: Centavos;
  motivo?: string;
  criadoEm: string;
}

export interface Emergencia {
  id: string;
  dataRetirada: DataISO;
  competencia: CompetenciaMensal;
  valorRetiradoCentavos: Centavos;
  valorRepostoCentavos: Centavos;
  motivo: string;
  categoriaId?: string;
  origemReserva: 'externa_pre_2027' | 'reserva_2027';
  /** Somente transferências explícitas de reserva externa afetam o caixa. Legado é informativo. */
  transferidaAoCaixa?: boolean;
  reposicoesCaixa?: Array<{ data: DataISO; valorCentavos: Centavos }>;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Recorrencia {
  id: string;
  tipoRegistro: 'receita' | 'despesa';
  descricao: string;
  valorCentavos: Centavos;
  diaMes: number;
  ativa: boolean;
  inicioCompetencia?: CompetenciaMensal;
  fimCompetencia?: CompetenciaMensal;
  competenciasGeradas?: CompetenciaMensal[];
  categoriaId?: string;
  origemReceita?: OrigemReceita;
  alunoId?: string;
  formaPagamento?: FormaPagamento;
  cartaoId?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ConfiguracaoSistema {
  id: 'principal';
  dataInicioAcompanhamento: DataISO;
  percentualReservaSalario: number;
  percentualReservaPersonal: number;
  tema: TemaPreferido;
  instituicaoCdbPadrao: string;
  percentualCdiPadrao: number;
  taxaCdiAnualManual?: number;
  dataTaxaCdiManual?: DataISO;
  serieHistoricaCdi?: PontoTaxaCdi[];
  alertasAtivos: boolean;
  metasAnuaisCentavos?: Record<string, Centavos>;
  lembreteBackupDias?: number;
  ultimoBackupSolicitadoEm?: string;
  atualizadoEm: string;
}

export interface FavoritoLancamento {
  id: string;
  tipo: 'despesa' | 'receita';
  descricao: string;
  categoriaId?: string;
  valorSugeridoCentavos?: Centavos;
  formaPagamento?: FormaPagamento;
  estabelecimento?: string;
  origemReceita?: OrigemReceita;
  ordem: number;
  criadoEm: string;
}

export interface MetadadoSistema {
  chave: string;
  valor: string;
  atualizadoEm: string;
}
