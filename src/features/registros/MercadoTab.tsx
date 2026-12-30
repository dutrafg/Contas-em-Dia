import type React from 'react';
import { ShoppingCart } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { calcularAnaliseMercado } from '@/domain/finance/mercado';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';

interface MercadoTabProps {
  analiseMercado: ReturnType<typeof calcularAnaliseMercado>;
  limiteMercadoInput: string;
  onChangeLimite: (valor: string) => void;
  onSalvarLimite: (e: React.FormEvent) => Promise<void>;
}

export function MercadoTab({
  analiseMercado,
  limiteMercadoInput,
  onChangeLimite,
  onSalvarLimite,
}: MercadoTabProps) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-accent" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink-primary">
                Controle dedicado de mercado
              </h2>
              <Badge tone={analiseMercado.avaliacao.tom}>
                {analiseMercado.avaliacao.rotulo}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-ink-secondary">
              Compras no cartão atualizam simultaneamente mercado e cartão sem duplicar a
              despesa total.
            </p>
          </div>

          <form onSubmit={(e) => void onSalvarLimite(e)} className="flex items-end gap-2">
            <Input
              label="Definir limite do mês (R$)"
              value={limiteMercadoInput}
              onChange={(e) => onChangeLimite(e.target.value)}
              placeholder="Ex.: 1200,00"
            />
            <Button type="submit">Salvar</Button>
          </form>
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="tabular-money font-semibold text-ink-primary">
              Gasto: {formatarMoedaBRL(analiseMercado.avaliacao.gastoCentavos)}
            </span>
            <span className="tabular-money text-ink-secondary">
              Limite: {formatarMoedaBRL(analiseMercado.avaliacao.limiteCentavos)} (
              {analiseMercado.avaliacao.percentual}%)
            </span>
          </div>
          <ProgressBar
            percentual={analiseMercado.avaliacao.percentual}
            tone={analiseMercado.avaliacao.tom}
            rotuloAcessivel="Uso do limite mensal de mercado"
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Restante</p>
            <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
              {formatarMoedaBRL(analiseMercado.avaliacao.restanteCentavos)}
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Média / compra</p>
            <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
              {formatarMoedaBRL(analiseMercado.mediaPorCompraCentavos)} (
              {analiseMercado.quantidadeCompras})
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Disponível / dia</p>
            <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
              {formatarMoedaBRL(analiseMercado.disponivelPorDiaRestanteCentavos)}
            </p>
          </div>
          <div className="rounded-control bg-surface-canvas p-3">
            <p className="text-xs text-ink-muted">Projeção do mês</p>
            <p className="tabular-money mt-1 text-sm font-semibold text-ink-primary">
              {analiseMercado.projecaoFechamentoCentavos !== null
                ? formatarMoedaBRL(analiseMercado.projecaoFechamentoCentavos)
                : 'Dados insuficientes'}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <h3 className="text-sm font-semibold text-ink-primary">Gastos por semana</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {analiseMercado.gastosSemanais.map((sem) => (
              <li key={sem.semana} className="flex justify-between">
                <span className="text-ink-secondary">{sem.rotulo}</span>
                <span className="tabular-money font-medium text-ink-primary">
                  {formatarMoedaBRL(sem.totalCentavos)}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-ink-primary">
            Histórico por estabelecimento
          </h3>
          {analiseMercado.porEstabelecimento.length === 0 ? (
            <p className="mt-3 text-xs text-ink-muted">
              Nenhuma compra de mercado registrada neste mês.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {analiseMercado.porEstabelecimento.map((est) => (
                <li key={est.estabelecimento} className="flex justify-between">
                  <span className="text-ink-secondary">
                    {est.estabelecimento} ({est.quantidade}x)
                  </span>
                  <span className="tabular-money font-medium text-ink-primary">
                    {formatarMoedaBRL(est.totalCentavos)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
