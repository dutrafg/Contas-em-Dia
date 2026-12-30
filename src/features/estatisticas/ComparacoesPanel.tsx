import { useMemo, useState } from 'react';
import { useApp } from '@/app/useApp';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { calcularComparacoes } from '@/domain/finance/comparacoes';
import { resumirOrcamentos } from '@/domain/finance/orcamentos';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { formatarDataBR, referenciaCompetencia } from '@/domain/finance/date';

export function ComparacoesPanel() {
  const { competencia, setDestino, setAbaRegistros } = useApp();
  const dados = useDadosFinanceiros(),
    ref = referenciaCompetencia(competencia);
  const cmp = useMemo(
    () => calcularComparacoes(dados, competencia, ref),
    [dados, competencia, ref]
  );
  const orc = useMemo(
    () =>
      resumirOrcamentos(
        dados.categorias,
        dados.despesas,
        dados.orcamentos,
        competencia,
        ref
      ),
    [dados, competencia, ref]
  );
  const [detalhe, setDetalhe] = useState('');
  const [limite, setLimite] = useState(30);
  const itens = detalhe
    ? dados.despesas
        .filter(
          (d) =>
            d.categoriaId === detalhe &&
            d.competencia === competencia &&
            d.data <= ref &&
            d.situacao === 'realizada'
        )
        .sort((a, b) => b.data.localeCompare(a.data))
    : [];
  return (
    <Card className="space-y-4">
      <h2 className="font-semibold">Comparações financeiras</h2>
      <p className="text-xs text-ink-muted">
        Visão por data da compra: cartões pelo valor da compra, não pelos pagamentos de
        fatura. Receitas na data efetiva.{' '}
        {cmp.mesCompleto
          ? 'Meses completos.'
          : cmp.dia > 0
            ? `Cortes equivalentes até o dia ${cmp.dia}, limitado ao último dia de cada mês.`
            : 'Competência futura: sem dados realizados até o corte.'}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-muted">
            <tr>
              <th className="text-left">Período</th>
              <th>Receitas</th>
              <th>Despesas</th>
              <th>Aportes</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['Mês selecionado', cmp.grupos.mes],
                ['Mês anterior', cmp.grupos.anterior],
                ['Trimestre até corte', cmp.grupos.trimestre],
                [
                  'Trimestre anterior até corte equivalente',
                  cmp.grupos.trimestreAnterior,
                ],
                ['Ano até corte', cmp.grupos.ano],
                ['Ano anterior até corte equivalente', cmp.grupos.anoAnterior],
              ] as const
            ).map(([nome, g]) => (
              <tr key={nome} className="border-t border-line-subtle">
                <th className="py-2 text-left font-medium">{nome}</th>
                {g.registros > 0 ? (
                  <>
                    <td className="text-right">{formatarMoedaBRL(g.receitas)}</td>
                    <td className="text-right">{formatarMoedaBRL(g.despesas)}</td>
                    <td className="text-right">{formatarMoedaBRL(g.aportes)}</td>
                  </>
                ) : (
                  <td colSpan={3} className="text-center text-ink-muted">
                    Sem registros
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        Parcelas futuras registradas (valor líquido de estornos, não saldo devedor):{' '}
        <strong>{formatarMoedaBRL(cmp.futuras)}</strong>
      </p>
      {cmp.variacoes.some((v) => v.diferenca !== 0) ? (
        <div>
          <h3 className="text-sm font-semibold">Categorias que mais mudaram</h3>
          <ul>
            {cmp.variacoes
              .filter((v) => v.diferenca !== 0)
              .slice(0, 5)
              .map((v) => (
                <li key={v.id} className="py-2 flex justify-between text-sm">
                  <button
                    className="text-left text-accent"
                    onClick={() => {
                      setDetalhe(v.id);
                      setLimite(30);
                    }}
                  >
                    {dados.categorias.find((c) => c.id === v.id)?.nome ?? v.id}
                  </button>
                  <span>
                    {v.diferenca > 0 ? 'Aumento' : 'Redução'}{' '}
                    {formatarMoedaBRL(Math.abs(v.diferenca))}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-ink-muted">
          Sem variações comparáveis suficientes entre os dois meses.
        </p>
      )}
      <h3 className="text-sm font-semibold">
        Planejado versus realizado · categorias com orçamento
      </h3>
      {orc
        .filter((o) => o.avaliacao.limiteCentavos > 0)
        .map((o) => (
          <div key={o.categoria.id} className="space-y-1">
            <button
              className="text-sm text-accent font-medium"
              onClick={() => {
                setDetalhe(o.categoria.id);
                setLimite(30);
              }}
            >
              {o.categoria.nome}
            </button>
            <div className="flex justify-between text-xs">
              <span>Realizado {formatarMoedaBRL(o.realizado)}</span>
              <span>Planejado {formatarMoedaBRL(o.avaliacao.limiteCentavos)}</span>
            </div>
            <div className="h-2 rounded-pill bg-surface-secondary">
              <div
                className={`h-full rounded-pill ${o.avaliacao.estado === 'excedido' ? 'bg-semantic-danger' : 'bg-accent'}`}
                style={{ width: `${Math.min(100, o.avaliacao.percentual)}%` }}
              />
            </div>
          </div>
        ))}
      {orc.every((o) => o.avaliacao.limiteCentavos === 0) && (
        <p className="text-xs text-ink-muted">Nenhum orçamento definido.</p>
      )}
      {detalhe && (
        <section className="space-y-2 border-t border-line-subtle pt-3">
          <h3 className="font-semibold text-sm">
            Lançamentos de{' '}
            {dados.categorias.find((c) => c.id === detalhe)?.nome ?? detalhe}
          </h3>
          <ul className="divide-y divide-line-subtle">
            {itens.slice(0, limite).map((d) => (
              <li key={d.id} className="py-2 flex justify-between gap-2 text-sm">
                <span>
                  {formatarDataBR(d.data)} · {d.descricao}
                </span>
                <strong>{formatarMoedaBRL(d.valorCentavos)}</strong>
              </li>
            ))}
          </ul>
          {itens.length > limite && (
            <Button size="sm" variant="secondary" onClick={() => setLimite(limite + 30)}>
              Mostrar mais
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setDetalhe('')}>
            Fechar detalhes
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setAbaRegistros('despesas');
              setDestino('registros');
            }}
          >
            Abrir Registros
          </Button>
        </section>
      )}
    </Card>
  );
}
