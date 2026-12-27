import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import type { ConfiguracaoSistema, DataISO, TemaPreferido } from '@/domain/types/finance';
import { configuracaoSistemaSchema } from '@/domain/validation/schemas';
import { notificarAlteracaoDados } from '@/services/crossTabSync';

export async function obterConfiguracao(
  database: ContasDatabase = db
): Promise<ConfiguracaoSistema | undefined> {
  return database.configuracoes.get('principal');
}

export async function atualizarConfiguracao(
  parcial: Partial<
    Pick<
      ConfiguracaoSistema,
      | 'tema'
      | 'percentualReservaSalario'
      | 'percentualReservaPersonal'
      | 'instituicaoCdbPadrao'
      | 'percentualCdiPadrao'
      | 'taxaCdiAnualManual'
      | 'dataTaxaCdiManual'
      | 'alertasAtivos'
      | 'serieHistoricaCdi'
    >
  >,
  database: ContasDatabase = db
): Promise<ConfiguracaoSistema> {
  const atualizada = await alteracaoAtomica(database, async () => {
    const atual = await database.configuracoes.get('principal');
    if (!atual) {
      throw new Error('Configuração principal não inicializada.');
    }

    const nova = configuracaoSistemaSchema.parse({
      ...atual,
      ...parcial,
      atualizadoEm: new Date().toISOString(),
    });

    await database.configuracoes.put(nova);
    return nova;
  });
  if (database === db) notificarAlteracaoDados();
  return atualizada;
}

export async function atualizarTema(
  tema: TemaPreferido,
  database: ContasDatabase = db
): Promise<ConfiguracaoSistema> {
  return atualizarConfiguracao({ tema }, database);
}

/**
 * Tenta atualizar a taxa CDI anual por fonte pública oficial do Banco Central (SGS série 4389).
 * Em caso de falha ou modo offline, preserva integralmente os dados anteriores.
 */
export async function tentarAtualizarCdiPublico(
  database: ContasDatabase = db
): Promise<{ taxa: number; data: DataISO }> {
  // SGS limita /ultimos/N a 20 pontos para a série diária. Consulta por intervalo.
  // Na primeira atualização, quatro anos; próximas consultas repetem sete dias
  // para incorporar correções oficiais (sem baixar novamente toda a série).
  const configuracao = await database.configuracoes.get('principal');
  const hoje = new Date();
  const inicio = new Date(hoje.getFullYear() - 4, hoje.getMonth(), hoje.getDate());
  const ultimo = (configuracao?.serieHistoricaCdi ?? [])
    .filter((p) => p.taxaDiariaPercentual !== undefined)
    .map((p) => p.data)
    .sort()
    .at(-1);
  if (ultimo) {
    const [ano = hoje.getFullYear(), mes = 1, dia = 1] = ultimo.split('-').map(Number);
    const sobreposicao = new Date(ano, mes - 1, dia - 7);
    if (sobreposicao <= hoje && sobreposicao > inicio)
      inicio.setTime(sobreposicao.getTime());
  }
  const br = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const urlDiario =
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=' +
    br(inicio) +
    '&dataFinal=' +
    br(hoje);
  const [anual, diario] = await Promise.all([
    fetch(
      'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json',
      { signal: AbortSignal.timeout(12000) }
    ),
    fetch(urlDiario, { signal: AbortSignal.timeout(12000) }),
  ]);
  if (!anual.ok || !diario.ok)
    throw new Error('Serviço público do Banco Central indisponível.');
  function interpretar(item: { data?: string; valor?: string }) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(item.data ?? '');
    const taxa = Number(item.valor?.replace(',', '.'));
    if (!m || !item.valor || !Number.isFinite(taxa) || taxa < 0)
      throw new Error('Dado CDI inválido.');
    return { data: `${m[3]}-${m[2]}-${m[1]}`, taxa };
  }
  const [atual, ...extra] = (await anual.json()) as Array<{
    data?: string;
    valor?: string;
  }>;
  if (!atual || extra.length) throw new Error('Série anual inválida.');
  const { taxa, data: dataIso } = interpretar(atual);
  const pontos = ((await diario.json()) as Array<{ data?: string; valor?: string }>).map(
    interpretar
  );
  if (!pontos.length) throw new Error('Histórico CDI vazio.');
  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    if (!config) throw new Error('Configuração ausente.');
    const mapa = new Map((config.serieHistoricaCdi ?? []).map((p) => [p.data, p]));
    for (const p of pontos)
      mapa.set(p.data, {
        ...mapa.get(p.data),
        data: p.data,
        taxaDiariaPercentual: p.taxa,
      });
    mapa.set(dataIso, { ...mapa.get(dataIso), data: dataIso, taxaAnualPercentual: taxa });
    const nova = configuracaoSistemaSchema.parse({
      ...config,
      serieHistoricaCdi: [...mapa.values()].sort((a, b) => a.data.localeCompare(b.data)),
      taxaCdiAnualManual: taxa,
      dataTaxaCdiManual: dataIso,
      atualizadoEm: new Date().toISOString(),
    });
    await database.configuracoes.put(nova);
  });
  if (database === db) notificarAlteracaoDados();
  return { taxa, data: dataIso };
}

/** Reinicializa toda a base financeira para o estado zerado da Edição 2027. */
export async function reinicializarBaseFinanceira(
  database: ContasDatabase = db
): Promise<void> {
  await alteracaoAtomica(database, async () => {
    for (const tabela of database.tables) {
      await tabela.clear();
    }
  });
  await inicializarBancoLocal(database);
  if (database === db) notificarAlteracaoDados();
}
