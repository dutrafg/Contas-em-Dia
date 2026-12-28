import { lazy, Suspense } from 'react';
import { AppProvider } from '@/app/AppContext';
import { useApp } from '@/app/useApp';
import { AppShell } from '@/components/layout/AppShell';
import { ToastProvider } from '@/components/ui/Toast';
import { CartoesScreen } from '@/features/cartoes/CartoesScreen';
import { ConfiguracoesScreen } from '@/features/configuracoes/ConfiguracoesScreen';
import { DashboardScreen } from '@/features/dashboard/DashboardScreen';
import { InvestimentosScreen } from '@/features/investimentos/InvestimentosScreen';
import { CentralLancamentoModal } from '@/features/lancamento/CentralLancamentoModal';
import { RegistrosScreen } from '@/features/registros/RegistrosScreen';

// Lazy loading do módulo de gráficos (Recharts) para manter o JS inicial leve
const EstatisticasScreen = lazy(
  () => import('@/features/estatisticas/EstatisticasScreen')
);

function ConteudoPrincipal() {
  const { destino, carregando, erroInicializacao, lancamentoRapidoAberto } = useApp();

  if (carregando) {
    return (
      <div
        role="status"
        className="flex min-h-[40vh] items-center justify-center text-sm text-ink-secondary"
      >
        Inicializando base financeira local...
      </div>
    );
  }

  if (erroInicializacao) {
    return (
      <div
        role="alert"
        className="rounded-card border border-semantic-danger/30 bg-surface-primary p-5 text-sm text-semantic-danger"
      >
        <p className="font-semibold">Não foi possível abrir o banco local.</p>
        <p className="mt-1 text-ink-secondary">{erroInicializacao}</p>
      </div>
    );
  }

  const tela = (() => {
    switch (destino) {
    case 'inicio':
      return <DashboardScreen />;
    case 'registros':
      return <RegistrosScreen />;
    case 'cartoes':
      return <CartoesScreen />;
    case 'investimentos':
      return <InvestimentosScreen />;
    case 'estatistica':
      return (
        <Suspense
          fallback={
            <div
              role="status"
              className="flex min-h-[30vh] items-center justify-center text-sm text-ink-secondary"
            >
              Carregando gráficos financeiros...
            </div>
          }
        >
          <EstatisticasScreen />
        </Suspense>
      );
      case 'configuracoes':
        return <ConfiguracoesScreen />;
    }
  })();

  return (
    <>
      {tela}
      {lancamentoRapidoAberto && <CentralLancamentoModal />}
    </>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <AppShell>
          <ConteudoPrincipal />
        </AppShell>
      </AppProvider>
    </ToastProvider>
  );
}
