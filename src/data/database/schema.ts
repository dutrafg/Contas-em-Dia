import Dexie, { type EntityTable } from 'dexie';
import type {
  AlunoSimplificado,
  Aporte,
  Cartao,
  Categoria,
  CompraCartao,
  ConfiguracaoSistema,
  Despesa,
  Emergencia,
  Fatura,
  FavoritoLancamento,
  Investimento,
  MetadadoSistema,
  Orcamento,
  PagamentoFatura,
  ParcelaCartao,
  Receita,
  Recorrencia,
  Reserva,
  Resgate,
} from '@/domain/types/finance';

const NOME_BANCO_PADRAO = 'ContasEmDia2027DB';
export const VERSAO_ESQUEMA_ATUAL = 3;

export function gerarChaveUnicaOrcamento(
  competencia: string,
  escopo: Orcamento['escopo'],
  referenciaId?: string
): string {
  return `${competencia}|${escopo}|${referenciaId ?? ''}`;
}

export class ContasDatabase extends Dexie {
  receitas!: EntityTable<Receita, 'id'>;
  alunos!: EntityTable<AlunoSimplificado, 'id'>;
  despesas!: EntityTable<Despesa, 'id'>;
  categorias!: EntityTable<Categoria, 'id'>;
  cartoes!: EntityTable<Cartao, 'id'>;
  comprasCartao!: EntityTable<CompraCartao, 'id'>;
  parcelasCartao!: EntityTable<ParcelaCartao, 'id'>;
  faturas!: EntityTable<Fatura, 'id'>;
  pagamentosFatura!: EntityTable<PagamentoFatura, 'id'>;
  orcamentos!: EntityTable<Orcamento, 'id'>;
  reservas!: EntityTable<Reserva, 'id'>;
  aportes!: EntityTable<Aporte, 'id'>;
  investimentos!: EntityTable<Investimento, 'id'>;
  resgates!: EntityTable<Resgate, 'id'>;
  emergencias!: EntityTable<Emergencia, 'id'>;
  recorrencias!: EntityTable<Recorrencia, 'id'>;
  favoritos!: EntityTable<FavoritoLancamento, 'id'>;
  configuracoes!: EntityTable<ConfiguracaoSistema, 'id'>;
  metadados!: EntityTable<MetadadoSistema, 'chave'>;

  constructor(nomeBanco: string = NOME_BANCO_PADRAO) {
    super(nomeBanco);

    // Versão 1 — Esquema inicial da Edição 2027 (R01–R10)
    this.version(1).stores({
      receitas: 'id, competencia, origem, situacao, dataPrevista, alunoId, recorrenciaId',
      alunos: 'id, nome, ativo',
      despesas:
        'id, competencia, data, categoriaId, formaPagamento, cartaoId, situacao, tipo, recorrenciaId',
      categorias: 'id, nome, ordem, arquivada',
      cartoes: 'id, nome, arquivado',
      comprasCartao: 'id, cartaoId, dataCompra, categoriaId, estornada',
      parcelasCartao: 'id, compraCartaoId, cartaoId, faturaId, competencia',
      faturas: 'id, [cartaoId+competencia], cartaoId, competencia, situacao',
      pagamentosFatura: 'id, faturaId, cartaoId, dataPagamento',
      orcamentos: 'id, [competencia+escopo], competencia, escopo, referenciaId',
      reservas: 'id, receitaId, competencia, origem, situacao',
      aportes: 'id, investimentoId, reservaId, competencia, data',
      investimentos: 'id, instituicao, ativo',
      resgates: 'id, investimentoId, competencia, data',
      emergencias: 'id, competencia, dataRetirada, origemReserva, categoriaId',
      recorrencias: 'id, tipoRegistro, ativa',
      configuracoes: 'id',
      metadados: 'chave',
    });

    // Versão 2 (R11 — B15): índice único composto lógico (&chaveUnica) em orçamentos + migração segura
    this.version(2)
      .stores({
        orcamentos:
          'id, &chaveUnica, [competencia+escopo], competencia, escopo, referenciaId',
      })
      .upgrade(async (tx) => {
        const tabelaOrc = tx.table<Orcamento, string>('orcamentos');
        const tabelaMeta = tx.table<MetadadoSistema, string>('metadados');
        const todos = await tabelaOrc.toArray();
        const porChave = new Map<string, Orcamento[]>();

        for (const item of todos) {
          const chave = gerarChaveUnicaOrcamento(
            item.competencia,
            item.escopo,
            item.referenciaId
          );
          const lista = porChave.get(chave) ?? [];
          lista.push(item);
          porChave.set(chave, lista);
        }

        const conflitos: Array<{ chave: string; descartados: Orcamento[] }> = [];
        for (const [chave, lista] of porChave.entries()) {
          lista.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
          const vencedor = lista[0];
          if (vencedor) {
            await tabelaOrc.put({ ...vencedor, chaveUnica: chave });
          }
          if (lista.length > 1) {
            const descartados = lista.slice(1);
            conflitos.push({ chave, descartados });
            await tabelaOrc.bulkDelete(descartados.map((d) => d.id));
          }
        }

        if (conflitos.length > 0) {
          await tabelaMeta.put({
            chave: 'migracao_v2_conflitos_orcamento',
            valor: JSON.stringify(conflitos),
            atualizadoEm: new Date().toISOString(),
          });
        }
      });

    // Versão 3 (R46): tabela local de favoritos de lançamento (migração não destrutiva)
    this.version(VERSAO_ESQUEMA_ATUAL).stores({
      favoritos: 'id, tipo, ordem, categoriaId',
    });
  }
}

export const db = new ContasDatabase();

/** Cria uma instância isolada do banco para testes automatizados e central de diagnóstico. */
export function criarBancoIsolado(sufixo: string): ContasDatabase {
  return new ContasDatabase(`${NOME_BANCO_PADRAO}_iso_${sufixo}`);
}
