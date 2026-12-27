import { useState, useEffect } from 'react';
import { useApp } from '@/app/useApp';
import { db } from '@/data/database/schema';
import {
  gerarRecorrenciasMes,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { inscreverAlteracaoDados } from '@/services/crossTabSync';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/useToast';
import type { Categoria, Recorrencia } from '@/domain/types/finance';
import { formatarMoedaBRL, reaisParaCentavos } from '@/domain/finance/money';

export function RecorrenciasPanel({ categorias }: { categorias: Categoria[] }) {
  const { competencia } = useApp();
  const { notificar } = useToast();
  const [lista, setLista] = useState<Recorrencia[]>([]);
  const [edit, setEdit] = useState<Recorrencia>();
  const [aberto, setAberto] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState('5');
  const [tipo, setTipo] = useState<'receita' | 'despesa'>('despesa');
  const [categoria, setCategoria] = useState('cat-mercado');
  const [origem, setOrigem] = useState<'salario' | 'personal' | 'outra'>('salario');
  const [fim, setFim] = useState('');
  useEffect(() => {
    const ler = () => void db.recorrencias.toArray().then(setLista);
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
    setOrigem(r?.origemReceita ?? 'salario');
    setFim(r?.fimCompetencia ?? '');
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
          formaPagamento: tipo === 'despesa' ? 'pix' : undefined,
        },
        edit?.id
      );
      setAberto(false);
      notificar(
        'Recorrência salva. Ocorrências já geradas permanecem intactas.',
        'success'
      );
    } catch (e) {
      notificar(e instanceof Error ? e.message : 'Não foi possível salvar.', 'error');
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
          } catch (e) {
            notificar(String(e), 'error');
          }
        }}
      >
        Gerar ocorrências do mês
      </Button>
      {lista.map((r) => (
        <div
          key={r.id}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2"
        >
          <span>
            {r.descricao} · {formatarMoedaBRL(r.valorCentavos)} ·{' '}
            {r.ativa ? 'Ativa' : 'Encerrada'}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => abrir(r)}>
              Editar futuras
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                if (
                  window.confirm(
                    r.ativa ? 'Encerrar as ocorrências futuras?' : 'Reativar recorrência?'
                  )
                ) {
                  await salvarRecorrencia({ ...r, ativa: !r.ativa }, r.id);
                }
              }}
            >
              {r.ativa ? 'Encerrar' : 'Reativar'}
            </Button>
          </div>
        </div>
      ))}
      {aberto && (
        <form onSubmit={salvar} className="grid gap-2">
          <label>
            Descrição{' '}
            <input
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
            />
          </label>
          <label>
            Valor (R$){' '}
            <input
              required
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
            />
          </label>
          <label>
            Dia do mês{' '}
            <input
              required
              type="number"
              min="1"
              max="31"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
            />
          </label>
          <label>
            Tipo{' '}
            <select
              value={tipo}
              disabled={!!edit}
              onChange={(e) => setTipo(e.target.value as typeof tipo)}
              className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
            >
              <option value="despesa">Despesa</option>
              <option value="receita">Receita</option>
            </select>
          </label>
          {tipo === 'despesa' ? (
            <label>
              Categoria{' '}
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
              >
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Origem{' '}
              <select
                value={origem}
                onChange={(e) => setOrigem(e.target.value as typeof origem)}
                className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
              >
                <option value="salario">Salário</option>
                <option value="personal">Personal</option>
                <option value="outra">Outra</option>
              </select>
            </label>
          )}
          <label>
            Encerrar após (opcional){' '}
            <input
              type="month"
              value={fim}
              onChange={(e) => setFim(e.target.value)}
              className="w-full bg-surface-primary border border-line-subtle rounded-control p-2"
            />
          </label>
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
