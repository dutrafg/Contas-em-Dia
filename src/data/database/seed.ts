import { DATA_INICIO_EDICAO_2027 } from '@/domain/finance/date';
import type { Categoria, ConfiguracaoSistema } from '@/domain/types/finance';
import { categoriaSchema, configuracaoSistemaSchema } from '@/domain/validation/schemas';
import { VERSAO_ESQUEMA_ATUAL, type ContasDatabase, db } from '@/data/database/schema';

export const VERSAO_APLICATIVO = '2.0.0-rc.15';
export const REVISAO_ATUAL = 'R100';

/**
 * Categorias iniciais conforme Seção 13 do protocolo mestre.
 * Não inclui categorias de veículos, combustível, motocicletas, IPVA ou financiamento automotivo.
 */
function criarCategoriasPadrao(agoraIso: string): Categoria[] {
  const definicoes: Array<
    Pick<Categoria, 'id' | 'nome' | 'subcategorias' | 'icone' | 'cor' | 'ordem'>
  > = [
    {
      id: 'cat-moradia',
      nome: 'Moradia',
      subcategorias: ['Aluguel', 'Manutenção'],
      icone: 'home',
      cor: '#2563eb',
      ordem: 1,
    },
    {
      id: 'cat-contas-basicas',
      nome: 'Contas básicas',
      subcategorias: ['Água', 'Energia elétrica'],
      icone: 'zap',
      cor: '#0891b2',
      ordem: 2,
    },
    {
      id: 'cat-mercado',
      nome: 'Mercado',
      subcategorias: ['Alimentação', 'Higiene', 'Limpeza'],
      icone: 'shopping-cart',
      cor: '#16a34a',
      ordem: 3,
    },
    {
      id: 'cat-saude',
      nome: 'Saúde',
      subcategorias: ['Farmácia', 'Consultas', 'Exames'],
      icone: 'heart-pulse',
      cor: '#dc2626',
      ordem: 4,
    },
    {
      id: 'cat-comunicacao',
      nome: 'Comunicação',
      subcategorias: ['Internet', 'Recarga de linha pré-paga'],
      icone: 'wifi',
      cor: '#4f46e5',
      ordem: 5,
    },
    {
      id: 'cat-compras',
      nome: 'Compras',
      subcategorias: ['Roupas', 'Eletrônicos', 'Compras online'],
      icone: 'shopping-bag',
      cor: '#9333ea',
      ordem: 6,
    },
    {
      id: 'cat-educacao',
      nome: 'Educação',
      subcategorias: ['Faculdade', 'Cursos', 'Materiais'],
      icone: 'graduation-cap',
      cor: '#0d9488',
      ordem: 7,
    },
    {
      id: 'cat-profissional',
      nome: 'Profissional',
      subcategorias: ['Despesas relacionadas ao personal trainer'],
      icone: 'dumbbell',
      cor: '#ea580c',
      ordem: 8,
    },
    {
      id: 'cat-lazer',
      nome: 'Lazer',
      subcategorias: ['Restaurantes', 'Passeios', 'Assinaturas'],
      icone: 'sparkles',
      cor: '#db2777',
      ordem: 9,
    },
    {
      id: 'cat-outros',
      nome: 'Outros',
      subcategorias: ['Gastos diversos', 'Imprevistos'],
      icone: 'circle-ellipsis',
      cor: '#64748b',
      ordem: 10,
    },
  ];

  return definicoes.map((item) =>
    categoriaSchema.parse({
      ...item,
      arquivada: false,
      padrao: true,
      criadoEm: agoraIso,
      atualizadoEm: agoraIso,
    })
  );
}

function criarConfiguracaoPadrao(agoraIso: string): ConfiguracaoSistema {
  return configuracaoSistemaSchema.parse({
    id: 'principal',
    dataInicioAcompanhamento: DATA_INICIO_EDICAO_2027,
    percentualReservaSalario: 10,
    percentualReservaPersonal: 30,
    tema: 'auto',
    instituicaoCdbPadrao: 'Banco Inter',
    percentualCdiPadrao: 100,
    alertasAtivos: true,
    atualizadoEm: agoraIso,
  });
}

interface ResultadoInicializacao {
  configuracao: ConfiguracaoSistema;
  totalCategorias: number;
  armazenamentoPersistente?: boolean;
}

/**
 * Inicializa o banco de forma idempotente e atômica.
 * Preserva integralmente os dados do usuário caso o banco já esteja populado.
 */
export async function inicializarRegistrosBase(database: ContasDatabase) {
  const agoraIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.configuracoes, database.categorias, database.metadados],
    async () => {
      let configuracao = await database.configuracoes.get('principal');
      if (!configuracao) {
        configuracao = criarConfiguracaoPadrao(agoraIso);
        await database.configuracoes.put(configuracao);
      }

      const quantidadeCategorias = await database.categorias.count();
      if (quantidadeCategorias === 0) {
        await database.categorias.bulkAdd(criarCategoriasPadrao(agoraIso));
      }

      await database.metadados.bulkPut([
        { chave: 'versao_app', valor: VERSAO_APLICATIVO, atualizadoEm: agoraIso },
        { chave: 'revisao_app', valor: REVISAO_ATUAL, atualizadoEm: agoraIso },
        {
          chave: 'versao_esquema',
          valor: String(VERSAO_ESQUEMA_ATUAL),
          atualizadoEm: agoraIso,
        },
      ]);

      const totalCategorias = await database.categorias.count();
      return { configuracao, totalCategorias };
    }
  );
}

export async function inicializarBancoLocal(
  database: ContasDatabase = db
): Promise<ResultadoInicializacao> {
  const resultado = await inicializarRegistrosBase(database);
  let armazenamentoPersistente: boolean | undefined;
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      const jaPersistente = await navigator.storage.persisted();
      armazenamentoPersistente = jaPersistente || (await navigator.storage.persist());
    } catch {
      armazenamentoPersistente = undefined;
    }
  }

  return {
    ...resultado,
    armazenamentoPersistente,
  };
}
