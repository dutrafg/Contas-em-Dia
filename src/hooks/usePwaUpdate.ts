import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface EstadoPwa {
  atualizacaoDisponivel: boolean;
  offlinePronto: boolean;
  aplicarAtualizacao: () => void;
  dispensarAviso: () => void;
}

/**
 * Gerencia o registro do Service Worker em modo controlado (prompt),
 * evitando recarregamentos forçados durante operações financeiras.
 */
export function usePwaUpdate(): EstadoPwa {
  const [atualizacaoDisponivel, setAtualizacaoDisponivel] = useState(false);
  const [offlinePronto, setOfflinePronto] = useState(false);
  const [atualizarSw, setAtualizarSw] = useState<((reload?: boolean) => Promise<void>) | null>(
    null
  );

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setAtualizacaoDisponivel(true);
      },
      onOfflineReady() {
        setOfflinePronto(true);
      },
    });
    setAtualizarSw(() => updateSW);
  }, []);

  const aplicarAtualizacao = useCallback(() => {
    if (atualizarSw) {
      void atualizarSw(true);
    }
  }, [atualizarSw]);

  const dispensarAviso = useCallback(() => {
    setAtualizacaoDisponivel(false);
    setOfflinePronto(false);
  }, []);

  return {
    atualizacaoDisponivel,
    offlinePronto,
    aplicarAtualizacao,
    dispensarAviso,
  };
}
