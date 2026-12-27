import { createContext, useContext } from 'react';
import type {
  CompetenciaMensal,
  ConfiguracaoSistema,
  TemaPreferido,
} from '@/domain/types/finance';

export type DestinoNavegacao =
  | 'inicio'
  | 'registros'
  | 'cartoes'
  | 'investimentos'
  | 'estatistica'
  | 'configuracoes';

interface AppContextValue {
  destino: DestinoNavegacao;
  setDestino: (destino: DestinoNavegacao) => void;
  competencia: CompetenciaMensal;
  avancarMes: () => void;
  voltarMes: () => void;
  irParaCompetenciaInicial: () => void;
  configuracao: ConfiguracaoSistema | null;
  totalCategorias: number;
  armazenamentoPersistente?: boolean;
  carregando: boolean;
  erroInicializacao: string | null;
  alterarTema: (tema: TemaPreferido) => Promise<void>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const contexto = useContext(AppContext);
  if (!contexto) {
    throw new Error('useApp deve ser utilizado dentro de AppProvider.');
  }
  return contexto;
}
