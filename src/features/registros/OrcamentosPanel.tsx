import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/useToast';
import { useApp } from '@/app/useApp';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';
import { deslocarCompetencia, referenciaCompetencia } from '@/domain/finance/date';
import { limiteCategoria, resumirOrcamentos } from '@/domain/finance/orcamentos';
import {
  criarCategoria,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import { reaisParaCentavos } from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';

export function OrcamentosPanel() {
  const { competencia } = useApp();
  const dados = useDadosFinanceiros();
  const { notificar } = useToast();
  const [edicao, setEdicao] = useState<{
    id: string;
    competencia: string;
    texto: string;
  } | null>(null);
  const [novaCategoria, setNovaCategoria] = useState('');
  const [criandoCategoria, setCriandoCategoria] = useState(false);
  const prioritarias = [
    'Aluguel',
    'Água',
    'Energia elétrica',
    'Farmácia',
    'Internet',
    'Telefonia pré-paga',
  ];
  const disponiveis = prioritarias.filter(
    (n) =>
      !dados.categorias.some(
        (c) => c.nome.toLocaleLowerCase('pt-BR') === n.toLocaleLowerCase('pt-BR')
      )
  );
  const linhas = resumirOrcamentos(
    dados.categorias,
    dados.despesas,
    dados.orcamentos,
    competencia,
    referenciaCompetencia(competencia)
  );
  const anterior = deslocarCompetencia(competencia, -1);
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Orçamento por categoria</h2>
        <p className="text-xs text-ink-secondary">
          Despesas pela data da compra, inclusive no cartão; faturas não são somadas
          novamente. Mude o mês no cabeçalho para consultar o histórico.
        </p>
      </div>
      {disponiveis.length > 0 && (
        <details className="rounded-control border border-line-subtle p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Categorias pessoais específicas
          </summary>
          <p className="my-2 text-xs text-ink-muted">
            As categorias existentes continuam intactas. Separe água, energia, aluguel e
            outras despesas somente se desejar; lançamentos anteriores permanecem na
            categoria original.
          </p>
          <form
            className="flex flex-wrap gap-2 items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                !novaCategoria ||
                criandoCategoria ||
                !disponiveis.includes(novaCategoria)
              )
                return;
              setCriandoCategoria(true);
              try {
                await criarCategoria(novaCategoria, '#64748b');
                setNovaCategoria('');
                notificar('Categoria criada; defina seu limite.', 'success');
              } catch {
                notificar('Não foi possível criar a categoria.', 'error');
              } finally {
                setCriandoCategoria(false);
              }
            }}
          >
            <label className="text-xs text-ink-secondary">
              Categoria específica
              <select
                className="block mt-1 min-h-[44px] rounded-control border border-line-subtle bg-surface-canvas px-3"
                value={novaCategoria}
                onChange={(e) => setNovaCategoria(e.target.value)}
              >
                <option value="">Selecione</option>
                {disponiveis.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <Button type="submit" size="sm" disabled={!novaCategoria || criandoCategoria}>
              Criar categoria
            </Button>
          </form>
        </details>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        {linhas.map(({ categoria: c, realizado, previsto, avaliacao: a }) => {
          const limiteAnterior = limiteCategoria(dados.orcamentos, anterior, c.id);
          const editando = edicao?.id === c.id && edicao.competencia === competencia;
          return (
            <section
              key={c.id}
              className="rounded-control border border-line-subtle p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{c.nome}</h3>
                <Badge tone={a.tom}>{a.rotulo}</Badge>
              </div>
              <div className="flex flex-wrap justify-between gap-1 text-xs text-ink-secondary">
                <span>Realizado {formatarMoedaBRL(realizado)}</span>
                <span>
                  Limite{' '}
                  {a.limiteCentavos > 0
                    ? formatarMoedaBRL(a.limiteCentavos)
                    : 'Não definido'}
                </span>
              </div>
              <ProgressBar
                percentual={a.percentual}
                tone={a.tom}
                rotuloAcessivel={`Orçamento ${c.nome}`}
              />
              <p className="text-xs text-ink-muted">
                Previsto {formatarMoedaBRL(previsto)} ·{' '}
                {a.limiteCentavos > 0
                  ? `${a.percentual}% utilizado · ${a.restanteCentavos >= 0 ? 'Restam' : 'Excedido'} ${formatarMoedaBRL(Math.abs(a.restanteCentavos))}`
                  : 'Sem limite'}
              </p>
              {editando ? (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await definirOrcamentoMensal(
                        competencia,
                        'categoria',
                        reaisParaCentavos(edicao.texto),
                        c.id
                      );
                      setEdicao(null);
                      notificar('Orçamento salvo.', 'success');
                    } catch {
                      notificar('Informe um limite válido.', 'error');
                    }
                  }}
                >
                  <Input
                    label={`Limite ${c.nome} (R$)`}
                    value={edicao.texto}
                    onChange={(e) => setEdicao({ ...edicao, texto: e.target.value })}
                    inputMode="decimal"
                  />
                  <Button type="submit" size="sm">
                    Salvar limite
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEdicao(null)}
                  >
                    Cancelar
                  </Button>
                  {limiteAnterior > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setEdicao({
                          ...edicao,
                          texto: (limiteAnterior / 100).toFixed(2).replace('.', ','),
                        })
                      }
                    >
                      Usar limite anterior
                    </Button>
                  )}
                </form>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEdicao({
                      id: c.id,
                      competencia,
                      texto: (a.limiteCentavos / 100).toFixed(2).replace('.', ','),
                    })
                  }
                >
                  Editar limite {c.nome}
                </Button>
              )}
            </section>
          );
        })}
      </div>
    </Card>
  );
}
