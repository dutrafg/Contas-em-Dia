import { z } from 'zod';
import { MAX_CENTAVOS_SEGUROS, MAX_PARCELAS_CARTAO } from '@/domain/finance/money';

const dataIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD')
  .refine((d) => {
    const t = new Date(d + 'T00:00:00Z');
    return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d;
  }, 'Data civil inválida');

const competenciaSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Competência deve estar no formato AAAA-MM');

const centavosPositivosSchema = z
  .number()
  .int()
  .safe()
  .positive()
  .max(MAX_CENTAVOS_SEGUROS);
const centavosNaoNegativosSchema = z
  .number()
  .int()
  .safe()
  .min(0)
  .max(MAX_CENTAVOS_SEGUROS);
const idObrigatorio = z.string().trim().min(1);
const timestampSchema = z.string().min(1);

const temaPreferidoSchema = z.enum(['auto', 'light', 'dark']);
const origemReceitaSchema = z.enum(['salario', 'personal', 'outra']);
const situacaoReceitaSchema = z.enum(['prevista', 'recebida']);
const formaPagamentoSchema = z.enum([
  'pix',
  'dinheiro',
  'debito',
  'credito',
  'boleto',
  'transferencia',
]);
const formaPagamentoSemCreditoSchema = z.enum([
  'pix',
  'dinheiro',
  'debito',
  'boleto',
  'transferencia',
]);
const situacaoDespesaSchema = z.enum(['prevista', 'realizada']);
const tipoDespesaSchema = z.enum(['fixa', 'variavel']);
const situacaoFaturaSchema = z.enum(['aberta', 'fechada', 'paga', 'parcial']);

export const configuracaoSistemaSchema = z.object({
  id: z.literal('principal'),
  dataInicioAcompanhamento: dataIsoSchema,
  percentualReservaSalario: z.number().min(0).max(100),
  percentualReservaPersonal: z.number().min(0).max(100),
  tema: temaPreferidoSchema,
  lembreteBackupDias: z.number().int().min(0).max(365).optional(),
  ultimoBackupSolicitadoEm: timestampSchema.optional(),
  instituicaoCdbPadrao: z.string().trim().min(1).max(80),
  percentualCdiPadrao: z.number().min(1).max(300),
  taxaCdiAnualManual: z.number().min(0).max(100).optional(),
  dataTaxaCdiManual: dataIsoSchema.optional(),
  serieHistoricaCdi: z
    .array(
      z.object({
        data: dataIsoSchema,
        taxaAnualPercentual: z.number().min(0).max(200).optional(),
        taxaDiariaPercentual: z.number().min(0).max(5).optional(),
      })
    )
    .optional(),
  alertasAtivos: z.boolean(),
  metasAnuaisCentavos: z
    .record(z.string().regex(/^20\d{2}$/), centavosNaoNegativosSchema)
    .optional(),
  atualizadoEm: timestampSchema,
});

export const categoriaSchema = z.object({
  id: idObrigatorio,
  nome: z.string().trim().min(1).max(60),
  subcategorias: z.array(z.string().trim().min(1).max(60)),
  icone: z.string().trim().min(1),
  cor: z.string().trim().min(1),
  ordem: z.number().int().min(0),
  arquivada: z.boolean(),
  padrao: z.boolean(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const alunoSchema = z.object({
  id: idObrigatorio,
  nome: z.string().trim().min(1).max(100),
  ativo: z.boolean(),
  valorMensalPadraoCentavos: centavosNaoNegativosSchema.optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const receitaSchema = z.object({
  id: idObrigatorio,
  descricao: z.string().trim().min(1).max(160),
  origem: origemReceitaSchema,
  alunoId: idObrigatorio.optional(),
  valorCentavos: centavosPositivosSchema,
  dataPrevista: dataIsoSchema,
  dataRecebimento: dataIsoSchema.optional(),
  competencia: competenciaSchema,
  situacao: situacaoReceitaSchema,
  percentualReservaAplicado: z.number().min(0).max(100),
  valorReservadoCentavos: centavosNaoNegativosSchema,
  recorrenciaId: idObrigatorio.optional(),
  observacoes: z.string().optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const despesaSchema = z.object({
  id: idObrigatorio,
  descricao: z.string().trim().min(1).max(160),
  valorCentavos: centavosPositivosSchema,
  categoriaId: idObrigatorio,
  subcategoria: z.string().optional(),
  data: dataIsoSchema,
  competencia: competenciaSchema,
  formaPagamento: formaPagamentoSchema,
  estabelecimento: z.string().optional(),
  cartaoId: idObrigatorio.optional(),
  compraCartaoId: idObrigatorio.optional(),
  tipo: tipoDespesaSchema,
  situacao: situacaoDespesaSchema,
  recorrenciaId: idObrigatorio.optional(),
  observacoes: z.string().optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const cartaoSchema = z.object({
  id: idObrigatorio,
  nome: z.string().trim().min(1).max(80),
  instituicao: z.string().trim().min(1).max(80),
  limiteBancarioCentavos: centavosNaoNegativosSchema,
  limitePessoalCentavos: centavosNaoNegativosSchema,
  diaFechamento: z.number().int().min(1).max(31),
  diaVencimento: z.number().int().min(1).max(31),
  cor: z.string().trim().min(1),
  arquivado: z.boolean(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const compraCartaoSchema = z.object({
  id: idObrigatorio,
  cartaoId: idObrigatorio,
  descricao: z.string().trim().min(1).max(160),
  valorTotalCentavos: centavosPositivosSchema,
  quantidadeParcelas: z.number().int().min(1).max(MAX_PARCELAS_CARTAO),
  dataCompra: dataIsoSchema,
  categoriaId: idObrigatorio,
  subcategoria: z.string().optional(),
  estabelecimento: z.string().optional(),
  estornada: z.boolean(),
  valorEstornadoCentavos: centavosNaoNegativosSchema.optional(),
  observacoes: z.string().optional(),
  historicoEventos: z
    .array(
      z.object({
        id: idObrigatorio,
        tipo: z.enum([
          'estorno_parcial',
          'estorno_total',
          'edicao_valor',
          'edicao_metadados',
        ]),
        data: dataIsoSchema,
        valorCentavos: centavosNaoNegativosSchema.optional(),
        valorAnteriorCentavos: centavosNaoNegativosSchema.optional(),
        observacao: z.string().optional(),
        registradoEm: timestampSchema,
      })
    )
    .optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const parcelaCartaoSchema = z.object({
  id: idObrigatorio,
  compraCartaoId: idObrigatorio,
  cartaoId: idObrigatorio,
  faturaId: idObrigatorio,
  numeroParcela: z.number().int().min(1).max(MAX_PARCELAS_CARTAO),
  totalParcelas: z.number().int().min(1).max(MAX_PARCELAS_CARTAO),
  valorCentavos: centavosNaoNegativosSchema,
  valorEstornadoCentavos: centavosNaoNegativosSchema.optional(),
  competencia: competenciaSchema,
  antecipada: z.boolean(),
  estornada: z.boolean(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const faturaSchema = z.object({
  id: idObrigatorio,
  cartaoId: idObrigatorio,
  competencia: competenciaSchema,
  dataFechamento: dataIsoSchema,
  dataVencimento: dataIsoSchema,
  situacao: situacaoFaturaSchema,
  valorPagoCentavos: centavosNaoNegativosSchema,
  creditoExcedenteCentavos: centavosNaoNegativosSchema.optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const pagamentoFaturaSchema = z.object({
  id: idObrigatorio,
  faturaId: idObrigatorio,
  cartaoId: idObrigatorio,
  dataPagamento: dataIsoSchema,
  valorCentavos: centavosPositivosSchema,
  formaPagamento: formaPagamentoSemCreditoSchema,
  observacoes: z.string().optional(),
  criadoEm: timestampSchema,
});

export const orcamentoSchema = z.object({
  id: idObrigatorio,
  chaveUnica: idObrigatorio.optional(),
  competencia: competenciaSchema,
  escopo: z.enum(['mercado', 'cartoes_total', 'cartao', 'categoria']),
  referenciaId: idObrigatorio.optional(),
  limiteCentavos: centavosNaoNegativosSchema,
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const reservaSchema = z.object({
  id: idObrigatorio,
  receitaId: idObrigatorio,
  origem: origemReceitaSchema,
  competencia: competenciaSchema,
  percentualAplicado: z.number().min(0).max(100),
  valorObrigatorioCentavos: centavosNaoNegativosSchema,
  situacao: z.enum(['pendente', 'parcial', 'cumprida']),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const aporteSchema = z.object({
  id: idObrigatorio,
  investimentoId: idObrigatorio,
  reservaId: idObrigatorio.optional(),
  data: dataIsoSchema,
  competencia: competenciaSchema,
  valorCentavos: centavosPositivosSchema,
  origemRecurso: z.enum(['reserva_salario', 'reserva_personal', 'extra']),
  observacoes: z.string().optional(),
  criadoEm: timestampSchema,
});

export const investimentoSchema = z.object({
  id: idObrigatorio,
  nome: z.string().trim().min(1).max(120),
  instituicao: z.string().trim().min(1).max(80),
  tipo: z.literal('cdb_cdi'),
  percentualCdi: z.number().positive().max(500),
  dataInicio: dataIsoSchema,
  dataVencimento: dataIsoSchema.optional(),
  liquidez: z.enum(['diaria', 'no_vencimento']),
  saldoInformadoBancoCentavos: centavosNaoNegativosSchema.optional(),
  dataSaldoInformado: dataIsoSchema.optional(),
  naturezaSaldoInformado: z.enum(['bruto', 'liquido']).optional(),
  historicoConciliacoes: z
    .array(
      z.object({
        id: idObrigatorio,
        dataSaldoInformado: dataIsoSchema,
        valorCentavos: centavosNaoNegativosSchema,
        natureza: z.enum(['bruto', 'liquido']),
        registradoEm: timestampSchema,
      })
    )
    .optional(),
  ativo: z.boolean(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const resgateSchema = z.object({
  id: idObrigatorio,
  investimentoId: idObrigatorio,
  data: dataIsoSchema,
  competencia: competenciaSchema,
  valorBrutoCentavos: centavosPositivosSchema,
  irCentavos: centavosNaoNegativosSchema.optional(),
  iofCentavos: centavosNaoNegativosSchema.optional(),
  valorLiquidoCentavos: centavosNaoNegativosSchema,
  motivo: z.string().optional(),
  criadoEm: timestampSchema,
});

export const emergenciaSchema = z.object({
  id: idObrigatorio,
  dataRetirada: dataIsoSchema,
  competencia: competenciaSchema,
  valorRetiradoCentavos: centavosPositivosSchema,
  valorRepostoCentavos: centavosNaoNegativosSchema,
  motivo: z.string().trim().min(1),
  categoriaId: idObrigatorio.optional(),
  origemReserva: z.enum(['externa_pre_2027', 'reserva_2027']),
  transferidaAoCaixa: z.boolean().optional(),
  reposicoesCaixa: z
    .array(z.object({ data: dataIsoSchema, valorCentavos: centavosPositivosSchema }))
    .optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const recorrenciaSchema = z.object({
  id: idObrigatorio,
  tipoRegistro: z.enum(['receita', 'despesa']),
  descricao: z.string().trim().min(1),
  valorCentavos: centavosPositivosSchema,
  diaMes: z.number().int().min(1).max(31),
  ativa: z.boolean(),
  inicioCompetencia: competenciaSchema.optional(),
  fimCompetencia: competenciaSchema.optional(),
  competenciasGeradas: z.array(competenciaSchema).optional(),
  categoriaId: idObrigatorio.optional(),
  origemReceita: origemReceitaSchema.optional(),
  alunoId: idObrigatorio.optional(),
  formaPagamento: formaPagamentoSchema.optional(),
  cartaoId: idObrigatorio.optional(),
  criadoEm: timestampSchema,
  atualizadoEm: timestampSchema,
});

export const metadadoSistemaSchema = z.object({
  chave: idObrigatorio,
  valor: z.string(),
  atualizadoEm: timestampSchema,
});

export const favoritoLancamentoSchema = z.object({
  id: idObrigatorio,
  tipo: z.enum(['despesa', 'receita']),
  descricao: z.string().trim().min(1).max(120),
  categoriaId: idObrigatorio.optional(),
  valorSugeridoCentavos: centavosPositivosSchema.optional(),
  formaPagamento: formaPagamentoSchema.optional(),
  estabelecimento: z.string().trim().max(120).optional(),
  origemReceita: origemReceitaSchema.optional(),
  ordem: z.number().int().min(0),
  criadoEm: timestampSchema,
});
