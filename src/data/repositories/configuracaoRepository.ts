import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import { inicializarRegistrosBase } from '@/data/database/seed';
import { validarDataCivil } from '@/domain/finance/date';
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
      | 'lembreteBackupDias'
      | 'ultimoBackupSolicitadoEm'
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
 * Busca JSON público do Banco Central com timeout e no máximo 1 retentativa em erro transitório (429/503).
 */
async function buscarJsonBcb(
  url: string,
  timeoutMs = 10000,
  maxTentativas = 2
): Promise<unknown> {
  let ultimoErro: Error | null = null;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (resp.status === 429) {
        ultimoErro = new Error(
          'Limite de requisições do Banco Central atingido (HTTP 429).'
        );
        if (tentativa < maxTentativas) continue;
        throw ultimoErro;
      }
      if (!resp.ok) {
        ultimoErro = new Error(
          `Serviço público do Banco Central indisponível (HTTP ${resp.status}).`
        );
        if (resp.status >= 500 && tentativa < maxTentativas) continue;
        throw ultimoErro;
      }
      return await resp.json();
    } catch (erro) {
      ultimoErro =
        erro instanceof Error
          ? erro
          : new Error('Falha de rede ao consultar o Banco Central.');
      if (tentativa < maxTentativas && ultimoErro.name !== 'TimeoutError') continue;
      throw ultimoErro;
    }
  }
  throw ultimoErro ?? new Error('Falha ao consultar o Banco Central.');
}

/**
 * R29 (B13/B22): Atualiza a taxa CDI anual (SGS 4389) e diária (SGS 12) com validação estrita
 * de esquema, datas civis, limites, duplicidade e merge incremental com sobreposição de 7 dias.
 * Em caso de falha, timeout, 429 ou modo offline, preserva integralmente os dados anteriores.
 */
export async function tentarAtualizarCdiPublico(
  database: ContasDatabase = db,
  opcoes?: { timeoutMs?: number; maxTentativas?: number }
): Promise<{ taxa: number; data: DataISO; pontosSincronizados: number }> {
  const timeoutMs = opcoes?.timeoutMs ?? 10000;
  const maxTentativas = opcoes?.maxTentativas ?? 2;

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
    if (sobreposicao <= hoje && sobreposicao > inicio) {
      inicio.setTime(sobreposicao.getTime());
    }
  }
  const br = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const urlAnual =
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json';
  const urlDiario =
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=' +
    br(inicio) +
    '&dataFinal=' +
    br(hoje);

  const [anualJson, diarioJson] = await Promise.all([
    buscarJsonBcb(urlAnual, timeoutMs, maxTentativas),
    buscarJsonBcb(urlDiario, timeoutMs, maxTentativas),
  ]);

  if (!Array.isArray(anualJson) || !Array.isArray(diarioJson)) {
    throw new Error('Formato de resposta inválido da API do Banco Central.');
  }

  function interpretar(
    item: unknown,
    limiteSuperior: number
  ): { data: DataISO; taxa: number } {
    if (!item || typeof item !== 'object') {
      throw new Error('Dado CDI inválido.');
    }
    const reg = item as { data?: unknown; valor?: unknown };
    const dataStr = typeof reg.data === 'string' ? reg.data.trim() : '';
    const valorStr = typeof reg.valor === 'string' ? reg.valor.trim() : '';
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataStr);
    const taxa = Number(valorStr.replace(',', '.'));
    if (!m || !valorStr || !Number.isFinite(taxa) || taxa < 0 || taxa > limiteSuperior) {
      throw new Error('Dado CDI fora dos limites ou formato inválido.');
    }
    const dataIso = validarDataCivil(`${m[3]}-${m[2]}-${m[1]}`);
    return { data: dataIso, taxa };
  }

  if (anualJson.length !== 1) {
    throw new Error('Série anual CDI inválida.');
  }
  const { taxa, data: dataIso } = interpretar(anualJson[0], 100);

  if (diarioJson.length === 0) {
    throw new Error('Histórico diário CDI vazio.');
  }
  const datasVistas = new Set<string>();
  const pontos = diarioJson.map((item) => {
    const parsed = interpretar(item, 5);
    if (datasVistas.has(parsed.data)) {
      throw new Error(`Data duplicada na série CDI recebida: ${parsed.data}`);
    }
    datasVistas.add(parsed.data);
    return parsed;
  });

  await alteracaoAtomica(database, async () => {
    const config = await database.configuracoes.get('principal');
    if (!config) throw new Error('Configuração ausente.');
    const mapa = new Map((config.serieHistoricaCdi ?? []).map((p) => [p.data, p]));
    for (const pt of pontos) {
      mapa.set(pt.data, {
        ...mapa.get(pt.data),
        data: pt.data,
        taxaDiariaPercentual: pt.taxa,
      });
    }
    mapa.set(dataIso, {
      ...mapa.get(dataIso),
      data: dataIso,
      taxaAnualPercentual: taxa,
    });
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
  return { taxa, data: dataIso, pontosSincronizados: pontos.length };
}

/** Reinicializa toda a base financeira para o estado zerado da Edição 2027. */
export async function reinicializarBaseFinanceira(
  database: ContasDatabase = db,
  revisaoEsperada?: number
): Promise<void> {
  await alteracaoAtomica(database, async () => {
    const atual = Number((await database.metadados.get('revisao_banco'))?.valor ?? 0);
    if (revisaoEsperada !== undefined && atual !== revisaoEsperada)
      throw new Error(
        'A base foi modificada. Gere um novo backup antes de reinicializar.'
      );
    for (const tabela of database.tables) {
      await tabela.clear();
    }
    await inicializarRegistrosBase(database);
  });
  if (database === db) notificarAlteracaoDados();
}

/** Atualiza apenas o ano selecionado dentro da mesma transação, preservando outros anos e backups. */
export async function definirMetaAnual(
  ano: string,
  valorCentavos: number,
  database: ContasDatabase = db
): Promise<void> {
  if (
    !/^20\d{2}$/.test(ano) ||
    Number(ano) < 2027 ||
    !Number.isSafeInteger(valorCentavos) ||
    valorCentavos < 0
  )
    throw new Error('Meta anual inválida.');
  await alteracaoAtomica(database, async () => {
    const atual = await database.configuracoes.get('principal');
    if (!atual) throw new Error('Configuração não inicializada.');
    const novas = { ...atual.metasAnuaisCentavos };
    if (valorCentavos === 0) delete novas[ano];
    else novas[ano] = valorCentavos;
    await database.configuracoes.put(
      configuracaoSistemaSchema.parse({
        ...atual,
        metasAnuaisCentavos: novas,
        atualizadoEm: new Date().toISOString(),
      })
    );
  });
  if (database === db) notificarAlteracaoDados();
}
