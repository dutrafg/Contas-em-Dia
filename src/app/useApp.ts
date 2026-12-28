import { createContext, useContext } from 'react';
import type {
  CompetenciaMensal,
  ConfiguracaoSistema,
  FormaPagamento,
  TemaPreferido,
} from '@/domain/types/finance';

export type DestinoNavegacao =
  | 'inicio'
  | 'registros'
  | 'cartoes'
  | 'investimentos'
  | 'estatistica'
  | 'configuracoes';

export type ModoLancamentoRapido = 'despesa' | 'receita' | 'mercado';

export interface PrefillLancamentoRapido {
  modo?: ModoLancamentoRapido;
  descricao?: string;
  valorTexto?: string;
  categoriaId?: string;
  formaPagamento?: FormaPagamento;
  estabelecimento?: string;
}

interface AppContextValue {
  destino: DestinoNavegacao;
  setDestino: (destino: DestinoNavegacao) => void;
  competencia: CompetenciaMensal;
  podeVoltarMes: boolean;
  avancarMes: () => void;
  voltarMes: () => void;
  irParaCompetenciaInicial: () => void;
  configuracao: ConfiguracaoSistema | null;
  totalCategorias: number;
  armazenamentoPersistente?: boolean;
  carregando: boolean;
  erroInicializacao: string | null;
  erroRecorrencia: string | null;
  tentarNovamenteRecorrencias: () => Promise<void>;
  dispensarErroRecorrencia: () => void;
  alterarTema: (tema: TemaPreferido) => Promise<void>;
  lancamentoRapidoAberto: boolean;
  modoLancamentoRapido: ModoLancamentoRapido;
  prefillLancamento: PrefillLancamentoRapido | null;
  abrirLancamentoRapido: (
    modo?: ModoLancamentoRapido,
    prefill?: PrefillLancamentoRapido
  ) => void;
  fecharLancamentoRapido: () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const contexto = useContext(AppContext);
  if (!contexto) {
    throw new Error('useApp deve ser utilizado dentro de AppProvider.');
  }
  return contexto;
}
