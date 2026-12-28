import { useCallback, useEffect, useState } from 'react';
import { db } from '@/data/database/schema';
import type {
  Aporte,
  Cartao,
  Categoria,
  CompraCartao,
  Despesa,
  Emergencia,
  Fatura,
  FavoritoLancamento,
  Investimento,
  Orcamento,
  PagamentoFatura,
  ParcelaCartao,
  Receita,
  Reserva,
  Resgate,
} from '@/domain/types/finance';
import { inscreverAlteracaoDados } from '@/services/crossTabSync';

interface SnapshotFinanceiro {
  receitas: Receita[];
  despesas: Despesa[];
  categorias: Categoria[];
  cartoes: Cartao[];
  comprasCartao: CompraCartao[];
  parcelasCartao: ParcelaCartao[];
  faturas: Fatura[];
  pagamentosFatura: PagamentoFatura[];
  orcamentos: Orcamento[];
  reservas: Reserva[];
  aportes: Aporte[];
  investimentos: Investimento[];
  resgates: Resgate[];
  emergencias: Emergencia[];
  favoritos: FavoritoLancamento[];
  carregando: boolean;
  erroLeitura?: string;
}

const ESTADO_INICIAL: SnapshotFinanceiro = {
  receitas: [],
  despesas: [],
  categorias: [],
  cartoes: [],
  comprasCartao: [],
  parcelasCartao: [],
  faturas: [],
  pagamentosFatura: [],
  orcamentos: [],
  reservas: [],
  aportes: [],
  investimentos: [],
  resgates: [],
  emergencias: [],
  favoritos: [],
  carregando: true,
};

let snapshotCache: SnapshotFinanceiro | null = null;
let promessaEmAndamento: Promise<SnapshotFinanceiro> | null = null;
let versaoSnapshot = 0;

function formatarErroIndexedDb(erro: unknown): string {
  if (erro instanceof Error) {
    if (erro.name === 'QuotaExceededError') {
      return 'Armazenamento local cheio. Exporte um backup e libere espaço no dispositivo.';
    }
    if (erro.name === 'AbortError' || erro.name === 'TransactionInactiveError') {
      return 'Leitura local interrompida temporariamente. Recarregue para sincronizar.';
    }
    return erro.message;
  }
  return 'Falha ao ler os dados locais no IndexedDB.';
}

async function lerSnapshotCoerente(forcarRecarga: boolean): Promise<SnapshotFinanceiro> {
  if (!forcarRecarga && snapshotCache) return snapshotCache;
  if (!forcarRecarga && promessaEmAndamento) return promessaEmAndamento;

  const versaoLocal = ++versaoSnapshot;
  const leitura = db
    .transaction('r', db.tables, () =>
      Promise.all([
        db.receitas.toArray(),
        db.despesas.toArray(),
        db.categorias.orderBy('ordem').toArray(),
        db.cartoes.toArray(),
        db.comprasCartao.toArray(),
        db.parcelasCartao.toArray(),
        db.faturas.toArray(),
        db.pagamentosFatura.toArray(),
        db.orcamentos.toArray(),
        db.reservas.toArray(),
        db.aportes.toArray(),
        db.investimentos.toArray(),
        db.resgates.toArray(),
        db.emergencias.toArray(),
        db.favoritos.orderBy('ordem').toArray(),
      ])
    )
    .then(
      ([
        receitas,
        despesas,
        categorias,
        cartoes,
        comprasCartao,
        parcelasCartao,
        faturas,
        pagamentosFatura,
        orcamentos,
        reservas,
        aportes,
        investimentos,
        resgates,
        emergencias,
        favoritos,
      ]): SnapshotFinanceiro => {
        const snap: SnapshotFinanceiro = {
          receitas,
            despesas,
          categorias,
          cartoes,
          comprasCartao,
          parcelasCartao,
          faturas,
          pagamentosFatura,
          orcamentos,
          reservas,
          aportes,
          investimentos,
          resgates,
          emergencias,
          favoritos,
          carregando: false,
        };
        if (versaoLocal === versaoSnapshot) {
          snapshotCache = snap;
        }
        return snap;
      }
    )
    .catch((erro): SnapshotFinanceiro => ({
      ...(snapshotCache ?? ESTADO_INICIAL),
      carregando: false,
      erroLeitura: formatarErroIndexedDb(erro),
    }))
    .finally(() => {
      if (versaoLocal === versaoSnapshot) {
        promessaEmAndamento = null;
      }
    });

  promessaEmAndamento = leitura;
  return leitura;
}

/**
 * Carrega o snapshot financeiro local do IndexedDB com cache coerente por versão
 * e tratamento seguro de erros de IndexedDB/quota, evitando leituras redundantes
 * ao navegar entre abas ou trocar de competência.
 */
export function useDadosFinanceiros(): SnapshotFinanceiro {
  const [dados, setDados] = useState<SnapshotFinanceiro>(
    () => snapshotCache ?? ESTADO_INICIAL
  );

  const carregar = useCallback(async (forcarRecarga = false) => {
    const snap = await lerSnapshotCoerente(forcarRecarga);
    setDados(snap);
  }, []);

  useEffect(() => {
    let ativo = true;
    void lerSnapshotCoerente(false).then((snap) => {
      if (ativo) setDados(snap);
    });
    const cancelar = inscreverAlteracaoDados(() => {
      snapshotCache = null;
      void lerSnapshotCoerente(true).then((snap) => {
        if (ativo) setDados(snap);
      });
    });
    return () => {
      ativo = false;
      cancelar();
    };
  }, [carregar]);

  return dados;
}
