import { useState, useEffect } from 'react';
import { useApp } from '@/app/useApp';
import { db } from '@/data/database/schema';
import {
  excluirRecorrencia,
  gerarRecorrenciasMes,
  preverEdicaoOcorrenciasFuturas,
  salvarRecorrencia,
  type PreviaEdicaoRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { inscreverAlteracaoDados } from '@/services/crossTabSync';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/useToast';
import type { Categoria, FormaPagamento, Recorrencia } from '@/domain/types/finance';
import { reaisParaCentavos } from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';

export function RecorrenciasPanel({ categorias }: { categorias: Categoria[] }) {
  const { competencia, configuracao } = useApp();
  const pctSalario = configuracao?.percentualReservaSalario ?? 10;
  const pctPersonal = configuracao?.percentualReservaPersonal ?? 30;
  const { notificar } = useToast();
  const [lista, setLista] = useState<Recorrencia[]>([]);
  const [edit, setEdit] = useState<Recorrencia>();
  const [aberto, setAberto] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState('5');
  const [tipo, setTipo] = useState<'receita' | 'despesa'>('despesa');
  const [categoria, setCategoria] = useState('cat-mercado');
  const [formaPagamento, setFormaPagamento] =
    useState<Exclude<FormaPagamento, 'credito'>>('pix');
  const [origem, setOrigem] = useState<'salario' | 'personal' | 'outra'>('salario');
  const [fim, setFim] = useState('');
  const [previaFuturas, setPreviaFuturas] = useState<PreviaEdicaoRecorrencia | null>(
    null
  );
  const [atualizarPrevistas, setAtualizarPrevistas] = useState(false);

  useEffect(() => {
    const ler = () => {
      void db.recorrencias.toArray().then(setLista);
    };
    ler();
    return inscreverAlteracaoDados(ler);
  }, []);

  function abrir(r?: Recorrencia) {
    setEdit(r);
    setDescricao(r?.descricao ?? '');
    setValor(r ? (r.valorCentavos / 100).toFixed(2).replace('.', ',') : '');
    setDia(String(r?.diaMes ?? 5));
    setTipo(r?.tipoRegistro ?? 'despesa');
    setCategoria(r?.categoriaId ?? 'cat-mercado');
    const formaValida =
      r?.formaPagamento && r.formaPagamento !== 'credito' ? r.formaPagamento : 'pix';
    setFormaPagamento(formaValida);
    setOrigem(r?.origemReceita ?? 'salario');
    setFim(r?.fimCompetencia ?? '');
    setAtualizarPrevistas(false);
    setPreviaFuturas(null);
    if (r) {
      void preverEdicaoOcorrenciasFuturas(r.id, competencia).then(setPreviaFuturas);
    }
    setAberto(true);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await salvarRecorrencia(
        {
          tipoRegistro: tipo,
          descricao,
          valorCentavos: reaisParaCentavos(valor),
          diaMes: Number(dia),
          ativa: edit?.ativa ?? true,
          inicioCompetencia: edit?.inicioCompetencia ?? competencia,
          fimCompetencia: fim || undefined,
          categoriaId: tipo === 'despesa' ? categoria : undefined,
          origemReceita: tipo === 'receita' ? origem : undefined,
          formaPagamento: tipo === 'despesa' ? formaPagamento : undefined,
        },
        edit?.id,
        db,
        edit && atualizarPrevistas
          ? { atualizarPrevistasAPartirDe: competencia }
          : undefined
      );
      setAberto(false);
      notificar(
        edit && atualizarPrevistas && previaFuturas?.quantidade
          ? `Recorrência salva e ${previaFuturas.quantidade} ocorrência(s) prevista(s) atualizada(s). Pagamentos anteriores intactos.`
          : 'Recorrência salva. Ocorrências já geradas permanecem intactas.',
        'success'
      );
    } catch (err) {
      notificar(err instanceof Error ? err.message : 'Não foi possível salvar.', 'error');
    }
  }

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="font-semibold text-sm">Recorrências mensais</h2>
        <Button variant="secondary" size="sm" onClick={() => abrir()}>
          Nova recorrência
        </Button>
      </div>
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          try {
            const n = await gerarRecorrenciasMes(competencia);
            notificar(`${n} ocorrências previstas geradas.`, 'info');
          } catch (err) {
            notificar(err instanceof Error ? err.message : String(err), 'error');
          }
        }}
      >
        Gerar ocorrências do mês
      </Button>
      {lista.map((r) => {
        return (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2"
          >
            <span className="text-sm text-ink-primary">
              {r.descricao} · {formatarMoedaBRL(r.valorCentavos)} · dia {r.diaMes} ·{' '}
              {r.ativa ? 'Ativa' : 'Encerrada'}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => abrir(r)}>
                Editar futuras
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  if (
                    window.confirm(
                      r.ativa
                        ? 'Encerrar as ocorrências futuras?'
                        : 'Reativar recorrência?'
                    )
                  ) {
                    await salvarRecorrencia({ ...r, ativa: !r.ativa }, r.id);
                  }
                }}
              >
                {r.ativa ? 'Encerrar' : 'Reativar'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  if (
                    window.confirm(
                      'Excluir esta regra de recorrência? Ocorrências já lançadas serão mantidas.'
                    )
                  ) {
                    await excluirRecorrencia(r.id);
                    notificar('Regra de recorrência excluída.', 'info');
                  }
                }}
              >
                Excluir
              </Button>
            </div>
          </div>
        );
      })}
      {aberto && (
        <form onSubmit={salvar} className="grid gap-3 border-t border-line-subtle pt-3">
          <Input
            label="Descrição"
            required
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor (R$)"
              required
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
            <Input
              label="Dia do mês"
              required
              type="number"
              min="1"
              max="31"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
            />
          </div>
          <Select
            label="Tipo"
            value={tipo}
            disabled={!!edit}
            onChange={(e) => setTipo(e.target.value as typeof tipo)}
          >
            <option value="despesa">Despesa</option>
            <option value="receita">Receita</option>
          </Select>
          {tipo === 'despesa' ? (
            <>
              <Select
                label="Categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
              <Select
                label="Forma de pagamento"
                value={formaPagamento}
                onChange={(e) =>
                  setFormaPagamento(e.target.value as Exclude<FormaPagamento, 'credito'>)
                }
              >
                <option value="pix">Pix</option>
                <option value="debito">Débito</option>
                <option value="boleto">Boleto</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="transferencia">Transferência</option>
              </Select>
              <p className="text-xs text-ink-muted">
                Cartão de crédito recorrente não é suportado aqui; use a aba Cartões para
                manter o ciclo de fatura íntegro.
              </p>
            </>
          ) : (
            <>
              <Select
                label="Origem"
                value={origem}
                onChange={(e) => setOrigem(e.target.value as typeof origem)}
              >
                <option value="salario">Salário ({pctSalario}%)</option>
                <option value="personal">Personal trainer ({pctPersonal}%)</option>
                <option value="outra">Outra</option>
              </Select>
            </>
          )}
          <Input
            label="Encerrar após (opcional)"
            type="month"
            value={fim}
            onChange={(e) => setFim(e.target.value)}
          />
          {edit && previaFuturas && previaFuturas.quantidade > 0 && (
            <label className="flex items-start gap-2 rounded-control border border-line-subtle bg-surface-canvas p-2.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={atualizarPrevistas}
                onChange={(e) => setAtualizarPrevistas(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Atualizar também {previaFuturas.quantidade} ocorrência(s) prevista(s) já
                gerada(s) a partir de {competencia} (
                {previaFuturas.competencias.join(', ')}). Pagamentos e recebimentos já
                confirmados nunca são alterados.
              </span>
            </label>
          )}
          <div className="flex gap-2">
            <Button type="submit">Salvar recorrência</Button>
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
