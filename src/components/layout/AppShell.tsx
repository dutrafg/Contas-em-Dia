import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Home,
  Eye,
  EyeOff,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  TrendingUp,
} from 'lucide-react';
import { sugerirLancamento } from '@/app/contextoLancamento';
import { useApp, type DestinoNavegacao } from '@/app/useApp';
import { formatarCompetenciaBR } from '@/domain/finance/date';
import { useToast } from '@/components/ui/useToast';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import { lerBarraRecolhida, salvarBarraRecolhida } from '@/services/preferenciaNavegacao';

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
  const {
    destino,
    ocultarValores,
    alternarPrivacidade,
    setDestino,
    abaRegistros,
    competencia,
    podeVoltarMes,
    avancarMes,
    voltarMes,
    erroRecorrencia,
    tentarNovamenteRecorrencias,
    dispensarErroRecorrencia,
    abrirLancamentoRapido,
    lancamentoRapidoAberto,
  } = useApp();
  const { avisos, notificar } = useToast();
  const [barraRecolhida, setBarraRecolhida] = useState(() => lerBarraRecolhida());
  const rotuloBarra = barraRecolhida
    ? 'Expandir barra lateral'
    : 'Recolher barra lateral';
  const IconeBarra = barraRecolhida ? PanelLeftOpen : PanelLeftClose;
  const alinhamento = barraRecolhida ? 'justify-center' : 'gap-3';
  const rotuloClasse = barraRecolhida ? 'sr-only' : undefined;

  // A navegação continua disponível mesmo se o navegador bloquear a preferência.
  function alternarBarra() {
    const proximo = !barraRecolhida;
    setBarraRecolhida(proximo);
    if (!salvarBarraRecolhida(proximo)) {
      notificar('Preferência visual disponível apenas nesta sessão.', 'info');
    }
  }

  const { atualizacaoDisponivel, aplicarAtualizacao, dispensarAviso } = usePwaUpdate();

  // Apenas o atalho global escolhe o formulário conforme a tela atual.
  function abrirLancamentoContextual() {
    const prefill = sugerirLancamento(destino, abaRegistros);
    abrirLancamentoRapido(prefill.modo, prefill);
  }

  return (
    <div className="ced-shell min-h-[100dvh] bg-surface-canvas text-ink-primary md:flex">
      {/* Navegação lateral adaptativa para tablets e computadores */}
      <aside
        aria-label="Navegação principal"
        className={`ced-sidebar hidden md:sticky md:top-0 md:flex md:h-[100dvh] md:shrink-0 md:flex-col md:overflow-y-auto md:border-r md:border-line-subtle md:bg-surface-primary ${
          barraRecolhida
            ? 'md:w-[var(--sidebar-collapsed-width)]'
            : 'md:w-[var(--sidebar-width)]'
        }`}
      >
        <div
          className={`flex h-[var(--header-height)] shrink-0 items-center border-b border-line-subtle px-3 ${barraRecolhida ? 'justify-center' : 'gap-2'}`}
        >
          {!barraRecolhida && (
            <>
              <div className="ced-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent text-sm font-semibold text-white">
                27
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink-primary">
                  Contas em Dia
                </p>
                <p className="truncate text-xs text-ink-muted">Edição 2027</p>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={alternarBarra}
            aria-label={rotuloBarra}
            title={rotuloBarra}
            aria-expanded={!barraRecolhida}
            aria-controls="ced-navegacao-lateral"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors hover:bg-surface-secondary hover:text-ink-primary"
          >
            <IconeBarra className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          id="ced-navegacao-lateral"
          className="flex flex-1 flex-col gap-1 p-3"
          aria-label="Seções do aplicativo"
        >
          {DESTINOS_PRINCIPAIS.map((item) => {
            const Icone = item.icone;
            const ativo = destino === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestino(item.id)}
                aria-current={ativo ? 'page' : undefined}
                title={barraRecolhida ? item.rotulo : undefined}
                className={`flex min-h-[44px] items-center ${alinhamento} rounded-control px-3 text-left text-sm font-medium transition-colors ${
                  ativo
                    ? 'bg-accent/10 text-accent'
                    : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
                }`}
              >
                <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className={rotuloClasse}>{item.rotulo}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line-subtle p-3">
          <button
            type="button"
            onClick={() => setDestino('configuracoes')}
            aria-current={destino === 'configuracoes' ? 'page' : undefined}
            title={barraRecolhida ? 'Configurações' : undefined}
            className={`flex min-h-[44px] w-full items-center ${alinhamento} rounded-control px-3 text-left text-sm font-medium transition-colors ${
              destino === 'configuracoes'
                ? 'bg-accent/10 text-accent'
                : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className={rotuloClasse}>Configurações</span>
          </button>
        </div>
      </aside>

      {/* Coluna principal aproveitando toda a largura disponível em telas maiores */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="ced-header safe-top sticky top-0 z-20 border-b border-line-subtle bg-surface-primary/95 backdrop-blur-sm">
          <div className="flex min-h-[var(--header-height)] items-center justify-between gap-1 px-2 sm:px-4 md:px-6">
            <div className="min-w-0">
              <h1 className="ced-heading text-base sm:text-lg font-semibold tracking-tight break-words text-ink-primary">
                {TITULOS_DESTINO[destino]}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              {destino !== 'configuracoes' && (
                <div
                  className="flex items-center rounded-pill border border-line-subtle bg-surface-canvas px-1"
                  aria-label="Seletor de mês e ano"
                >
                  <button
                    type="button"
                    onClick={voltarMes}
                    disabled={!podeVoltarMes}
                    aria-label="Mês anterior"
                    title={
                      podeVoltarMes
                        ? 'Mês anterior'
                        : 'Início do acompanhamento financeiro: janeiro de 2027'
                    }
                    className={`flex h-11 w-8 sm:w-11 items-center justify-center rounded-pill transition-colors ${
                      podeVoltarMes
                        ? 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
                        : 'cursor-not-allowed text-ink-muted/40'
                    }`}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-0 w-[60px] sm:w-[126px] px-0.5 text-center text-xs font-medium text-ink-primary sm:text-sm">
                    <span className="sm:hidden">
                      {formatarCompetenciaBR(competencia).slice(0, 3)}{' '}
                      {competencia.slice(0, 4)}
                    </span>
                    <span className="hidden sm:inline">
                      {formatarCompetenciaBR(competencia)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={avancarMes}
                    aria-label="Próximo mês"
                    className="flex h-11 w-8 sm:w-11 items-center justify-center rounded-pill text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={alternarPrivacidade}
                aria-pressed={ocultarValores}
                aria-label={
                  ocultarValores
                    ? 'Mostrar valores financeiros'
                    : 'Ocultar valores financeiros'
                }
                title={
                  ocultarValores
                    ? 'Mostrar valores financeiros'
                    : 'Ocultar valores financeiros'
                }
                className="flex h-11 w-9 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary"
              >
                {ocultarValores ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              {/* Ação global única em telas maiores; smartphones usam o botão flutuante. */}
              <button
                type="button"
                onClick={abrirLancamentoContextual}
                aria-label="Novo lançamento"
                title="Novo lançamento"
                className="hidden min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover md:flex"
              >
                <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">Novo lançamento</span>
              </button>

              <button
                type="button"
                onClick={() => setDestino('configuracoes')}
                aria-label="Abrir configurações"
                aria-current={destino === 'configuracoes' ? 'page' : undefined}
                className={`flex h-11 w-9 items-center justify-center rounded-control transition-colors md:hidden ${
                  destino === 'configuracoes'
                    ? 'bg-accent/10 text-accent'
                    : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary'
                }`}
              >
                <Settings className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {erroRecorrencia && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-semantic-danger/30 bg-semantic-danger/10 px-4 py-2 text-xs text-ink-primary md:px-6"
            >
              <span className="flex items-center gap-2 font-medium text-semantic-danger">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {erroRecorrencia}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void tentarNovamenteRecorrencias()}
                  className="min-h-[36px] rounded-control bg-semantic-danger px-3 text-xs font-medium text-white"
                >
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={dispensarErroRecorrencia}
                  className="min-h-[36px] rounded-control px-2 text-xs font-medium text-ink-secondary hover:bg-surface-secondary"
                >
                  Dispensar
                </button>
              </div>
            </div>
          )}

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

        {avisos}
        <main className="flex-1 min-w-0 w-full max-w-[1160px] mx-auto px-3 pb-[calc(10rem+env(safe-area-inset-bottom,0px))] pt-4 md:px-6 md:pb-8 md:pt-6">
          {children}
        </main>
      </div>

      {/* Botão flutuante de lançamento rápido em smartphones (R38) */}
      {!lancamentoRapidoAberto && destino !== 'configuracoes' && (
        <button
          type="button"
          onClick={abrirLancamentoContextual}
          aria-label="Novo lançamento rápido"
          className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-elevated transition-transform active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* Navegação inferior com cinco destinos principais em smartphones */}
      <nav
        aria-label="Navegação inferior"
        className="ced-nav safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line-subtle bg-surface-primary md:hidden"
      >
        <div className="grid grid-cols-5 gap-0.5 px-1 py-0.5">
          {DESTINOS_PRINCIPAIS.map((item) => {
            const Icone = item.icone;
            const ativo = destino === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestino(item.id)}
                aria-label={item.rotulo}
                aria-current={ativo ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors ${
                  ativo ? 'text-accent bg-accent/10 font-semibold' : 'text-ink-secondary'
                }`}
              >
                <Icone className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">
                  {item.id === 'investimentos' ? 'Investir' : item.rotulo}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
