const CANAL_SINCRONIZACAO = 'contas-em-dia-2027-sync';

type OuvinteSincronizacao = () => void;

const ouvintesLocais = new Set<OuvinteSincronizacao>();
let canal: BroadcastChannel | null = null;

function obterCanal(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!canal) {
    canal = new BroadcastChannel(CANAL_SINCRONIZACAO);
    canal.onmessage = () => {
      ouvintesLocais.forEach((fn) => fn());
    };
  }
  return canal;
}

/** Notifica a aba atual e demais abas abertas após uma escrita confirmada no IndexedDB. */
export function notificarAlteracaoDados(): void {
  ouvintesLocais.forEach((fn) => fn());
  try {
    obterCanal()?.postMessage({ tipo: 'dados_atualizados', em: Date.now() });
  } catch {
    // Em ambientes sem suporte a BroadcastChannel, mantém sincronização local
  }
}

/** Inscreve um componente ou hook para recarregar dados quando houver alteração em qualquer aba. */
export function inscreverAlteracaoDados(ouvinte: OuvinteSincronizacao): () => void {
  obterCanal();
  ouvintesLocais.add(ouvinte);
  return () => {
    ouvintesLocais.delete(ouvinte);
  };
}
