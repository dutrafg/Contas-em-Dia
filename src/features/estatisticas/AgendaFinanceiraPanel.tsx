import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/useToast';
import { useApp } from '@/app/useApp';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';
import {
  dataPadraoCompetencia,
  formatarDataBR,
  hojeCivil,
  referenciaCompetencia,
} from '@/domain/finance/date';
import { obterDiasNoMes } from '@/domain/finance/mercado';
import { montarAgendaMensal } from '@/domain/finance/estatisticas';
import { calcularHorizonteFinanceiro } from '@/domain/finance/projecoes';
import { reaisParaCentavos } from '@/domain/finance/money';
import { formatarValorVisivel as formatarMoedaBRL } from '@/services/privacidadeVisual';
import { atualizarDespesa } from '@/data/repositories/despesaRepository';
import { confirmarRecebimentoReceita } from '@/data/repositories/receitaRepository';
import { pagarFatura } from '@/data/repositories/cartaoRepository';

type Item = ReturnType<typeof montarAgendaMensal>[number];
export function AgendaFinanceiraPanel({ agenda }: { agenda: Item[] }) {
  const { competencia, setDestino, setAbaRegistros } = useApp();
  const dados = useDadosFinanceiros();
  const { notificar } = useToast();
  const [dia, setDia] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [selecionado, setSelecionado] = useState<Item | null>(null);
  const [data, setData] = useState('');
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  const ref = referenciaCompetencia(competencia);
  const horizonte = calcularHorizonteFinanceiro(dados, competencia, ref);
  const dias = obterDiasNoMes(competencia);
  const inicio = new Date(`${competencia}-01T12:00:00`).getDay();
  const aportes = dados.aportes.filter(
    (a) => a.competencia === competencia && a.data <= ref
  );
  const diaValido = dia.startsWith(competencia) ? dia : '';
  const itens = agenda.filter(
    (i) =>
      (!diaValido || i.data === diaValido) &&
      (filtro === 'todos' ||
        (filtro === 'pendentes'
          ? !['pago', 'recebido'].includes(i.status)
          : i.tipo === filtro))
  );
  const pendente = selecionado && !['pago', 'recebido'].includes(selecionado.status);
  const registro = selecionado?.id.replace(/^ag-(?:rec|desp|fat)-/, '') ?? '';
  const despesa = dados.despesas.find((d) => d.id === registro);
  const receita = dados.receitas.find((r) => r.id === registro);
  const podeConfirmar =
    pendente &&
    (selecionado?.tipo === 'fatura' ||
      (despesa?.situacao === 'prevista' && despesa.formaPagamento !== 'credito') ||
      receita?.situacao === 'prevista');
  function abrir(item: Item) {
    setSelecionado(item);
    setData(dataPadraoCompetencia(competencia));
    setValor((item.valorCentavos / 100).toFixed(2).replace('.', ','));
  }
  async function confirmar() {
    if (!selecionado || salvando || !podeConfirmar) return;
    if (data > hojeCivil() || data < '2027-01-01') {
      notificar('Informe uma data efetiva entre o início de 2027 e hoje.', 'error');
      return;
    }
    setSalvando(true);
    try {
      if (selecionado.tipo === 'fatura')
        await pagarFatura(registro, reaisParaCentavos(valor), data);
      else if (selecionado.tipo === 'receita')
        await confirmarRecebimentoReceita(registro, data);
      else if (despesa)
        await atualizarDespesa({ ...despesa, data, situacao: 'realizada' });
      notificar('Registro confirmado.', 'success');
      setSelecionado(null);
    } catch (e) {
      notificar(e instanceof Error ? e.message : 'Não foi possível confirmar.', 'error');
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h2 className="font-semibold">Previsão para o fim do mês</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(
            [
              ['Saldo em caixa', horizonte.saldoAtual],
              ['Compromissos pendentes', horizonte.compromissos],
              ['Receitas previstas', horizonte.entradaPrevista],
              ['Saldo projetado', horizonte.saldoProjetado],
              ['Reserva pendente total', horizonte.reservaPendente],
              ['Reserva sobre receitas previstas', horizonte.reservaPrevista],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <p className="text-xs text-ink-muted">{label}</p>
              <p className="tabular-money font-semibold">{formatarMoedaBRL(v)}</p>
            </div>
          ))}
          <div className="col-span-2">
            <p className="text-xs text-ink-muted">
              Disponível até próximo recebimento registrado
            </p>
            <p className="tabular-money font-semibold">
              {horizonte.disponivelAteProximo === null
                ? 'Sem recebimento futuro registrado'
                : formatarMoedaBRL(horizonte.disponivelAteProximo)}
            </p>
            {horizonte.proximo && (
              <p className="text-xs">
                {formatarDataBR(horizonte.proximo)} · inclui vencimentos do dia
              </p>
            )}
          </div>
        </div>
        <p className="text-xs text-ink-muted">
          Inclui compromissos registrados e, quando há dados suficientes, estimativa dos
          gastos variáveis. Não é garantia de saldo futuro.
        </p>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">Calendário financeiro</h2>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
              <span key={d} className="text-ink-muted">
                {d}
              </span>
            ))}
            {Array.from({ length: inicio }, (_, i) => (
              <span key={'v' + i} />
            ))}
            {Array.from({ length: dias }, (_, i) => {
              const d = `${competencia}-${String(i + 1).padStart(2, '0')}`;
              const eventos = agenda.filter((x) => x.data === d);
              const n = eventos.length + aportes.filter((a) => a.data === d).length;
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={`${i + 1} — ${formatarDataBR(d)}: ${n} registros`}
                  aria-pressed={diaValido === d}
                  onClick={() => setDia(diaValido === d ? '' : d)}
                  className={`min-h-[44px] rounded-control border flex flex-col items-center justify-center ${diaValido === d ? 'border-accent bg-accent/10 text-accent' : 'border-line-subtle bg-surface-canvas'}`}
                >
                  <span className="font-semibold">{i + 1}</span>
                  {n > 0 && (
                    <span
                      className={`text-[10px] ${eventos.some((e) => e.status === 'atrasado') ? 'text-semantic-danger' : 'text-accent'}`}
                    >
                      {n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <Button size="sm" variant="ghost" onClick={() => setDia('')}>
            Todos os dias
          </Button>
        </Card>
        <Card className="space-y-3">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">
              {diaValido ? formatarDataBR(diaValido) : 'Movimentos do mês'}
            </h2>
            <select
              aria-label="Filtrar agenda"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              className="rounded-control border border-line-subtle bg-surface-canvas p-2 text-sm"
            >
              <option value="todos">Todos</option>
              <option value="pendentes">Pendentes / atrasados</option>
              <option value="receita">Receitas</option>
              <option value="despesa">Despesas</option>
              <option value="fatura">Faturas</option>
            </select>
          </div>
          {itens.length === 0 && (
            <p className="text-sm text-ink-muted">Nenhum movimento para o filtro.</p>
          )}
          <ul className="divide-y divide-line-subtle">
            {itens.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="w-full flex flex-wrap justify-between gap-2 py-3 text-left"
                  onClick={() => abrir(item)}
                >
                  <span>
                    <strong className="block text-sm">{item.titulo}</strong>
                    <span className="text-xs text-ink-muted">
                      {formatarDataBR(item.data)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block tabular-money font-semibold">
                      {formatarMoedaBRL(item.valorCentavos)}
                    </span>
                    <Badge
                      tone={
                        ['pago', 'recebido'].includes(item.status)
                          ? 'positive'
                          : item.status === 'atrasado'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.status}
                    </Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {filtro === 'todos' &&
            aportes
              .filter((a) => !diaValido || a.data === diaValido)
              .map((a) => (
                <p key={a.id} className="text-sm">
                  Aporte realizado · {formatarDataBR(a.data)} ·{' '}
                  {formatarMoedaBRL(a.valorCentavos)}
                </p>
              ))}
        </Card>
      </div>
      <Modal
        aberto={!!selecionado}
        titulo={selecionado?.titulo ?? 'Movimento'}
        onFechar={() => setSelecionado(null)}
      >
        {selecionado && (
          <div className="space-y-3">
            <p>
              {formatarDataBR(selecionado.data)} · {selecionado.status} ·{' '}
              {formatarMoedaBRL(selecionado.valorCentavos)}
            </p>
            {podeConfirmar && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void confirmar();
                }}
              >
                <Input
                  label="Data efetiva"
                  type="date"
                  min="2027-01-01"
                  max={hojeCivil()}
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  required
                />
                {selecionado.tipo === 'fatura' && (
                  <Input
                    label="Valor pago (R$)"
                    inputMode="decimal"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    required
                  />
                )}
                <Button type="submit" disabled={salvando}>
                  {selecionado.tipo === 'receita'
                    ? 'Confirmar recebimento'
                    : 'Confirmar pagamento'}
                </Button>
              </form>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                if (selecionado.tipo === 'fatura') setDestino('cartoes');
                else {
                  setAbaRegistros(
                    selecionado.tipo === 'receita' ? 'receitas' : 'despesas'
                  );
                  setDestino('registros');
                }
              }}
            >
              Abrir {selecionado.tipo === 'fatura' ? 'cartões' : 'registros'}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
