import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppContext, type DestinoNavegacao } from '@/app/useApp';
import { inicializarBancoLocal } from '@/data/database/seed';
import { inscreverAlteracaoDados } from '@/services/crossTabSync';
import { db } from '@/data/database/schema';
import { atualizarTema } from '@/data/repositories/configuracaoRepository';
import { COMPETENCIA_INICIAL_2027, deslocarCompetencia } from '@/domain/finance/date';
import type {
  CompetenciaMensal,
  ConfiguracaoSistema,
  TemaPreferido,
} from '@/domain/types/finance';

function aplicarTemaNoDocumento(tema: TemaPreferido): void {
  if (typeof document === 'undefined') return;

  const prefereEscuro =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const resolvido = tema === 'auto' ? (prefereEscuro ? 'dark' : 'light') : tema;
  document.documentElement.setAttribute('data-theme', resolvido);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [destino, setDestino] = useState<DestinoNavegacao>('inicio');
  const [competencia, setCompetencia] = useState<CompetenciaMensal>(
    COMPETENCIA_INICIAL_2027
  );
  const [configuracao, setConfiguracao] = useState<ConfiguracaoSistema | null>(null);
  const [totalCategorias, setTotalCategorias] = useState(0);
  const [armazenamentoPersistente, setArmazenamentoPersistente] = useState<
    boolean | undefined
  >(undefined);
  const [carregando, setCarregando] = useState(true);
  const [erroInicializacao, setErroInicializacao] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;

    inicializarBancoLocal()
      .then((res) => {
        if (!ativo) return;
        setConfiguracao(res.configuracao);
        setTotalCategorias(res.totalCategorias);
        setArmazenamentoPersistente(res.armazenamentoPersistente);
        aplicarTemaNoDocumento(res.configuracao.tema);
        setCarregando(false);
      })
      .catch((err: unknown) => {
        if (!ativo) return;
        const mensagem =
          err instanceof Error ? err.message : 'Falha ao inicializar banco local.';
        setErroInicializacao(mensagem);
        setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, []);

  useEffect(() => {
    if (!configuracao || configuracao.tema !== 'auto') return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const aoAlterar = () => aplicarTemaNoDocumento('auto');
    mediaQuery.addEventListener('change', aoAlterar);
    return () => mediaQuery.removeEventListener('change', aoAlterar);
  }, [configuracao]);

  useEffect(() => inscreverAlteracaoDados(() => {
    void db.configuracoes.get('principal').then(c => {if(c){setConfiguracao(c);aplicarTemaNoDocumento(c.tema);}});
  }), []);

  const avancarMes = useCallback(() => {
    setCompetencia((atual) => deslocarCompetencia(atual, 1));
  }, []);

  const voltarMes = useCallback(() => {
    setCompetencia((atual) => deslocarCompetencia(atual, -1));
  }, []);

  const irParaCompetenciaInicial = useCallback(() => {
    setCompetencia(COMPETENCIA_INICIAL_2027);
  }, []);

  const alterarTema = useCallback(async (tema: TemaPreferido) => {
    const atualizada = await atualizarTema(tema);
    setConfiguracao(atualizada);
    aplicarTemaNoDocumento(atualizada.tema);
  }, []);

  return (
    <AppContext.Provider
      value={{
        destino,
        setDestino,
        competencia,
        avancarMes,
        voltarMes,
        irParaCompetenciaInicial,
        configuracao,
        totalCategorias,
        armazenamentoPersistente,
        carregando,
        erroInicializacao,
        alterarTema,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
