import type { ReactNode } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Home,
  ListChecks,
  RefreshCw,
  Settings,
  TrendingUp,
} from 'lucide-react';
import { useApp, type DestinoNavegacao } from '@/app/useApp';
import { formatarCompetenciaBR } from '@/domain/finance/date';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';

interface ItemNavegacao {
  id: Exclude<DestinoNavegacao, 'configuracoes'>;
  rotulo: string;
  icone: typeof Home;
}

const DESTINOS_PRINCIPAIS: ItemNavegacao[] = [
  { id: 'inicio', rotulo: 'Início', icone: Home },
  { id: 'registros', rotulo: 'Registros', icone: ListChecks },
  { id: 'cartoes', rotulo: 'Cartões', icone: CreditCard },
  { id: 'investimentos', rotulo: 'Investimentos', icone: TrendingUp },
  { id: 'estatistica', rotulo: 'Estatística', icone: BarChart3 },
];

const TITULOS_DESTINO: Record<DestinoNavegacao, string> = {
  inicio: 'Início',
  registros: 'Registros',
  cartoes: 'Cartões',
  investimentos: 'Investimentos',
  estatistica: 'Estatística',
  configuracoes: 'Configurações',
};

export function AppShell({ children }: { children: ReactNode }) {
  const { destino, setDestino, competencia, avancarMes, voltarMes } = useApp();
  const { atualizacaoDisponivel, aplicarAtualizacao, dispensarAviso } = usePwaUpdate();

  return (
    <div className="min-h-[100dvh] bg-surface-canvas text-ink-primary md:flex">
      {/* Navegação lateral adaptativa para tablets e computadores */}
      <aside
        aria-label="Navegação principal"
        className="hidden md:flex md:w-[var(--sidebar-width)] md:shrink-0 md:flex-col md:border-r md:border-line-subtle md:bg-surface-primary"
      >
        <div className="flex h-[var(--header-height)] items-center gap-3 border-b border-line-subtle px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-control bg-accent text-sm font-semibold text-white">
            27
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink-primary">
              Contas em Dia
            </p>
            <p className="truncate text-xs text-ink-muted">Edição 2027</p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Seções do aplicativo">
          {DESTINOS_PRINCIPAIS.map((item) => {
            const Icone = item.icone;
            const ativo = destino === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestino(item.id)}
                aria-current={ativo ? 'page' : undefined}
                className={`flex min-h-[44px] items-center gap-3 rounded-control px-3 text-left text-sm font-medium transition-colors ${
                  ativo
                    ? 'bg-accent/10 text-accent'
                    : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
                }`}
              >
                <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.rotulo}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line-subtle p-3">
          <button
            type="button"
            onClick={() => setDestino('configuracoes')}
            aria-current={destino === 'configuracoes' ? 'page' : undefined}
            className={`flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium transition-colors ${
              destino === 'configuracoes'
                ? 'bg-accent/10 text-accent'
                : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Configurações</span>
          </button>
        </div>
      </aside>

      {/* Coluna principal aproveitando toda a largura disponível em telas maiores */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-top sticky top-0 z-20 border-b border-line-subtle bg-surface-primary/95 backdrop-blur-sm">
          <div className="flex min-h-[var(--header-height)] items-center justify-between gap-2 px-4 md:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold tracking-tight text-ink-primary">
                {TITULOS_DESTINO[destino]}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {destino !== 'configuracoes' && (
                <div
                  className="flex items-center rounded-pill border border-line-subtle bg-surface-canvas px-1"
                  aria-label="Seletor de mês e ano"
                >
                  <button
                    type="button"
                    onClick={voltarMes}
                    aria-label="Mês anterior"
                    className="flex h-11 w-9 sm:w-11 items-center justify-center rounded-pill text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-0 w-[96px] sm:w-[126px] px-1 text-center text-xs font-medium text-ink-primary sm:text-sm">
                    {formatarCompetenciaBR(competencia)}
                  </span>
                  <button
                    type="button"
                    onClick={avancarMes}
                    aria-label="Próximo mês"
                    className="flex h-11 w-9 sm:w-11 items-center justify-center rounded-pill text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setDestino('configuracoes')}
                aria-label="Abrir configurações"
                aria-current={destino === 'configuracoes' ? 'page' : undefined}
                className={`flex h-11 w-11 items-center justify-center rounded-control transition-colors md:hidden ${
                  destino === 'configuracoes'
                    ? 'bg-accent/10 text-accent'
                    : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
                }`}
              >
                <Settings className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {atualizacaoDisponivel && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-accent/10 px-4 py-2 text-xs text-ink-primary md:px-6"
            >
              <span className="flex items-center gap-2 font-medium">
                <RefreshCw className="h-4 w-4 text-accent" aria-hidden="true" />
                Nova versão do Contas em Dia disponível.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={aplicarAtualizacao}
                  className="min-h-[36px] rounded-control bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Atualizar agora
                </button>
                <button
                  type="button"
                  onClick={dispensarAviso}
                  className="min-h-[36px] rounded-control px-2 text-xs font-medium text-ink-secondary hover:bg-surface-secondary"
                >
                  Depois
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="flex-1 min-w-0 px-3 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] pt-4 md:px-6 md:pb-8 md:pt-6">
          {children}
        </main>
      </div>

      {/* Navegação inferior com cinco destinos principais em smartphones */}
      <nav
        aria-label="Navegação inferior"
        className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line-subtle bg-surface-primary md:hidden"
      >
        <div className="grid grid-cols-5">
          {DESTINOS_PRINCIPAIS.map((item) => {
            const Icone = item.icone;
            const ativo = destino === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestino(item.id)}
                aria-current={ativo ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors ${
                  ativo ? 'text-accent' : 'text-ink-secondary'
                }`}
              >
                <Icone className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{item.rotulo}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
