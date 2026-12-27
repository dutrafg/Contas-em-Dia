import { useCallback, useEffect, useState } from 'react';
import { db } from '@/data/database/schema';
import type {
  AlunoSimplificado,
  Aporte,
  Cartao,
  Categoria,
  CompraCartao,
  Despesa,
  Emergencia,
  Fatura,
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
  alunos: AlunoSimplificado[];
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
  carregando: boolean;
}

const ESTADO_INICIAL: SnapshotFinanceiro = {
  receitas: [],
  alunos: [],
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
  carregando: true,
};

/**
 * Carrega o snapshot financeiro local do IndexedDB e atualiza automaticamente
 * em qualquer alteração na aba atual ou em outras abas abertas.
 */
export function useDadosFinanceiros(): SnapshotFinanceiro {
  const [dados, setDados] = useState<SnapshotFinanceiro>(ESTADO_INICIAL);

  const carregar = useCallback(async () => {
    const [
      receitas,
      alunos,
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
    ] = await db.transaction('r', db.tables, () => Promise.all([
      db.receitas.toArray(),
      db.alunos.toArray(),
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
    ]));

    setDados({
      receitas,
      alunos,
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
      carregando: false,
    });
  }, []);

  useEffect(() => {
    void carregar();
    return inscreverAlteracaoDados(() => {
      void carregar();
    });
  }, [carregar]);

  return dados;
}
