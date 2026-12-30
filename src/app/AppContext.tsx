import { aplicarPrivacidade, lerPrivacidade } from '@/services/privacidadeVisual';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  AppContext,
  type AbaRegistros,
  type DestinoNavegacao,
  type ModoLancamentoRapido,
  type PrefillLancamentoRapido,
} from '@/app/useApp';
import { inicializarBancoLocal } from '@/data/database/seed';
import { inscreverAlteracaoDados } from '@/services/crossTabSync';
import { db } from '@/data/database/schema';
import { atualizarTema } from '@/data/repositories/configuracaoRepository';
import {
  gerarRecorrenciasMes,
  limparFalhasRecorrencia,
  registrarFalhaRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import {
  COMPETENCIA_INICIAL_2027,
  deslocarCompetencia,
  hojeCivil,
} from '@/domain/finance/date';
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
  const [ocultarValores, setOcultarValores] = useState(() => {
    const valor = lerPrivacidade();
    aplicarPrivacidade(valor);
    return valor;
  });
  const alternarPrivacidade = useCallback(
    () =>
      setOcultarValores((atual) => {
        const novo = !atual;
        aplicarPrivacidade(novo, true);
        return novo;
      }),
    []
  );
  useEffect(() => {
    const sync = () => {
      const valor = lerPrivacidade();
      aplicarPrivacidade(valor);
      setOcultarValores(valor);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const [destino, setDestino] = useState<DestinoNavegacao>('inicio');
  const [abaEstatistica, setAbaEstatistica] = useState<'graficos' | 'agenda'>('graficos');
  const [abaRegistros, setAbaRegistros] = useState<AbaRegistros>('despesas');
  const [competencia, setCompetencia] = useState<CompetenciaMensal>(() => {
    const atual = hojeCivil().slice(0, 7);
    return atual > COMPETENCIA_INICIAL_2027 ? atual : COMPETENCIA_INICIAL_2027;
  });
  const [configuracao, setConfiguracao] = useState<ConfiguracaoSistema | null>(null);
  const [totalCategorias, setTotalCategorias] = useState(0);
  const [armazenamentoPersistente, setArmazenamentoPersistente] = useState<
    boolean | undefined
  >(undefined);
  const [carregando, setCarregando] = useState(true);
  const [erroInicializacao, setErroInicializacao] = useState<string | null>(null);
  const [erroRecorrencia, setErroRecorrencia] = useState<string | null>(null);

  // Central de lançamento rápido (R38)
  const [lancamentoRapidoAberto, setLancamentoRapidoAberto] = useState(false);
  const [modoLancamentoRapido, setModoLancamentoRapido] =
    useState<ModoLancamentoRapido>('despesa');
  const [prefillLancamento, setPrefillLancamento] =
    useState<PrefillLancamentoRapido | null>(null);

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

  const executarGeracaoRecorrencias = useCallback(async (comp: CompetenciaMensal) => {
    if (comp < COMPETENCIA_INICIAL_2027) return;
    try {
      await gerarRecorrenciasMes(comp);
      setErroRecorrencia(null);
      limparFalhasRecorrencia();
    } catch (err: unknown) {
      const registro = registrarFalhaRecorrencia(comp, err);
      setErroRecorrencia(
        `Não foi possível gerar recorrências de ${comp}: ${registro.mensagem}`
      );
    }
  }, []);

  // R41 + C08: geração automática, idempotente, transacional e com relatório explícito de falha
  useEffect(() => {
    if (carregando || competencia < COMPETENCIA_INICIAL_2027) return;
    void executarGeracaoRecorrencias(competencia);
  }, [carregando, competencia, executarGeracaoRecorrencias]);

  useEffect(
    () =>
      inscreverAlteracaoDados(() => {
        void db.configuracoes.get('principal').then((c) => {
          if (c) {
            setConfiguracao(c);
            aplicarTemaNoDocumento(c.tema);
          }
        });
      }),
    []
  );

  const podeVoltarMes = competencia > COMPETENCIA_INICIAL_2027;

  const avancarMes = useCallback(() => {
    setCompetencia((atual) => deslocarCompetencia(atual, 1));
  }, []);

  // C09: Impede navegação para competências anteriores a janeiro de 2027
  const voltarMes = useCallback(() => {
    setCompetencia((atual) => {
      if (atual <= COMPETENCIA_INICIAL_2027) return COMPETENCIA_INICIAL_2027;
      const anterior = deslocarCompetencia(atual, -1);
      return anterior < COMPETENCIA_INICIAL_2027 ? COMPETENCIA_INICIAL_2027 : anterior;
    });
  }, []);

  const irParaCompetenciaInicial = useCallback(() => {
    setCompetencia(COMPETENCIA_INICIAL_2027);
  }, []);

  const tentarNovamenteRecorrencias = useCallback(async () => {
    await executarGeracaoRecorrencias(competencia);
  }, [competencia, executarGeracaoRecorrencias]);

  const dispensarErroRecorrencia = useCallback(() => {
    setErroRecorrencia(null);
  }, []);

  const alterarTema = useCallback(async (tema: TemaPreferido) => {
    const atualizada = await atualizarTema(tema);
    setConfiguracao(atualizada);
    aplicarTemaNoDocumento(atualizada.tema);
  }, []);

  const abrirLancamentoRapido = useCallback(
    (modo: ModoLancamentoRapido = 'despesa', prefill?: PrefillLancamentoRapido) => {
      setModoLancamentoRapido(prefill?.modo ?? modo);
      setPrefillLancamento(prefill ?? null);
      setLancamentoRapidoAberto(true);
    },
    []
  );

  const fecharLancamentoRapido = useCallback(() => {
    setLancamentoRapidoAberto(false);
    setPrefillLancamento(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        destino,
        ocultarValores,
        alternarPrivacidade,
        setDestino,
        abaRegistros,
        abaEstatistica,
        setAbaEstatistica,
        setAbaRegistros,
        competencia,
        podeVoltarMes,
        avancarMes,
        voltarMes,
        irParaCompetenciaInicial,
        configuracao,
        totalCategorias,
        armazenamentoPersistente,
        carregando,
        erroInicializacao,
        erroRecorrencia,
        tentarNovamenteRecorrencias,
        dispensarErroRecorrencia,
        alterarTema,
        lancamentoRapidoAberto,
        modoLancamentoRapido,
        prefillLancamento,
        abrirLancamentoRapido,
        fecharLancamentoRapido,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
