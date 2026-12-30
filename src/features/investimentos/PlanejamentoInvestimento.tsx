import { useState } from 'react';
import { useApp } from '@/app/useApp';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/useToast';
import { definirMetaAnual } from '@/data/repositories/configuracaoRepository';
import { calcularMetaInvestimento } from '@/domain/finance/metas';
import { reaisParaCentavos } from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { formatarDataBR, referenciaCompetencia } from '@/domain/finance/date';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { obterDiasNoMes } from '@/domain/finance/mercado';

export function PlanejamentoInvestimento() {
  const { competencia, configuracao } = useApp();
  const dados = useDadosFinanceiros();
  const { notificar } = useToast();
  const [edicao, setEdicao] = useState<{ ano: string; valor: string } | null>(null);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const ano = competencia.slice(0, 4),
    ref = referenciaCompetencia(competencia);
  const anual = calcularMetaInvestimento(
    dados.receitas,
    dados.aportes,
    competencia,
    ref,
    true
  );
  const mensal = calcularMetaInvestimento(
    dados.receitas,
    dados.aportes,
    competencia,
    ref
  );
  const porOrigem = (['salario', 'personal'] as const).map((origem) => ({
    origem,
    meta: calcularMetaInvestimento(
      dados.receitas.filter((r) => r.origem === origem),
      [],
      competencia,
      ref
    ),
  }));
  const nominal = configuracao?.metasAnuaisCentavos?.[ano] ?? 0;
  const alvo = nominal || anual.metaPrevista;
  const percentual = alvo > 0 ? Math.round((anual.aplicado / alvo) * 100) : 0;
  const historico = mostrarHistorico
    ? Array.from({ length: 12 }, (_, i) => {
        const comp = `${ano}-${String(i + 1).padStart(2, '0')}`;
        const fim = `${comp}-${obterDiasNoMes(comp)}`;
        const corte = ref < fim ? ref : fim;
        const meta = calcularMetaInvestimento(dados.receitas, dados.aportes, comp, corte);
        // Posição patrimonial somente até o corte civil; meses futuros não são acumulados artificialmente.
        const patrimonio =
          comp > ref.slice(0, 7)
            ? null
            : dados.investimentos.reduce(
                (s, inv) =>
                  s +
                  calcularPosicaoCdb(
                    inv,
                    dados.aportes,
                    dados.resgates,
                    {
                      taxaCdiAnualConstante: configuracao?.taxaCdiAnualManual,
                      serieHistoricaCdi: configuracao?.serieHistoricaCdi,
                    },
                    corte
                  ).patrimonioConsideradoCentavos,
                0
              );
        return { comp, meta, patrimonio };
      })
    : [];
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h2 className="font-semibold">Planejamento de investimento · {ano}</h2>
          <p className="text-xs text-ink-muted">
            Percentual aplicado a cada receita; saldo e rendimentos estimados não são
            garantia.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            setEdicao({ ano, valor: (nominal / 100).toFixed(2).replace('.', ',') })
          }
        >
          Meta anual nominal
        </Button>
      </div>
      {edicao?.ano === ano && (
        <form
          className="flex flex-wrap gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await definirMetaAnual(ano, reaisParaCentavos(edicao.valor));
              setEdicao(null);
              notificar('Meta anual salva.', 'success');
            } catch {
              notificar('Valor inválido.', 'error');
            }
          }}
        >
          <Input
            label="Meta nominal anual (R$; zero = automática)"
            value={edicao.valor}
            onChange={(e) => setEdicao({ ...edicao, valor: e.target.value })}
          />
          <Button type="submit">Salvar meta</Button>
          <Button type="button" variant="ghost" onClick={() => setEdicao(null)}>
            Cancelar
          </Button>
        </form>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ['Meta prevista do mês', formatarMoedaBRL(mensal.metaPrevista)],
            ['Aportado no mês', formatarMoedaBRL(mensal.aplicado)],
            ['Meta automática anual', formatarMoedaBRL(anual.metaPrevista)],
            ['Aportado no ano', formatarMoedaBRL(anual.aplicado)],
            ['Obrigação anual confirmada', formatarMoedaBRL(anual.metaConfirmada)],
            ['Pendente confirmado no ano', formatarMoedaBRL(anual.pendente)],
            [
              'Taxa de aporte sobre renda recebida',
              anual.taxaGuardada === null
                ? 'Sem renda recebida'
                : `${anual.taxaGuardada}%`,
            ],
            [
              'Meta anual de acompanhamento',
              alvo > 0 ? formatarMoedaBRL(alvo) : 'Sem meta',
            ],
          ] as const
        ).map(([label, v]) => (
          <div key={label}>
            <p className="text-xs text-ink-muted">{label}</p>
            <p className="tabular-money font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-line-subtle pt-3 text-sm">
        {porOrigem.map(({ origem, meta }) => (
          <div key={origem}>
            <p className="text-xs text-ink-muted">
              {origem === 'salario' ? 'Salário' : 'Personal trainer'} · percentuais
              históricos
            </p>
            <p className="tabular-money font-semibold">
              {formatarMoedaBRL(meta.metaConfirmada)}
            </p>
            <p className="text-xs text-ink-muted">
              Previsto: {formatarMoedaBRL(meta.metaPrevista)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-secondary">
        Falta aportar no mês (obrigação confirmada):{' '}
        <strong>{formatarMoedaBRL(mensal.pendente)}</strong>
      </p>
      <ProgressBar
        percentual={percentual}
        rotuloAcessivel="Progresso da meta anual"
        tone={alvo > 0 && percentual >= 100 ? 'positive' : 'info'}
      />
      <p className="text-xs text-ink-secondary">
        Aportes previstos = percentuais sobre receitas registradas, sem lançar aportes
        fictícios no caixa. Resgates não são receita.
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setMostrarHistorico(!mostrarHistorico)}
      >
        {mostrarHistorico ? 'Ocultar' : 'Ver'} evolução anual e aportes
      </Button>
      {mostrarHistorico && (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-muted">
                <tr>
                  <th className="text-left">Mês</th>
                  <th>Meta</th>
                  <th>Aportes</th>
                  <th>Patrimônio no corte</th>
                </tr>
              </thead>
              <tbody>
                {historico.map(({ comp, meta, patrimonio }) => (
                  <tr key={comp} className="border-t border-line-subtle">
                    <td className="py-2">{comp}</td>
                    <td className="text-right">{formatarMoedaBRL(meta.metaPrevista)}</td>
                    <td className="text-right">{formatarMoedaBRL(meta.aplicado)}</td>
                    <td className="text-right">
                      {patrimonio === null ? 'Futuro' : formatarMoedaBRL(patrimonio)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="font-semibold text-sm">Aportes registrados no mês</h3>
          <ul className="divide-y divide-line-subtle">
            {dados.aportes
              .filter((a) => a.competencia === competencia && a.data <= ref)
              .map((a) => (
                <li key={a.id} className="py-2 flex justify-between text-sm">
                  <span>
                    {formatarDataBR(a.data)} ·{' '}
                    {dados.investimentos.find((i) => i.id === a.investimentoId)?.nome ??
                      'CDB'}
                  </span>
                  <strong>{formatarMoedaBRL(a.valorCentavos)}</strong>
                </li>
              ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
