import type { AvaliacaoLimite } from './limites';
import type { calcularHorizonteFinanceiro } from './projecoes';
import type { calcularMetaInvestimento } from './metas';
import type { resumirOrcamentos } from './orcamentos';
import type { montarAgendaMensal } from './estatisticas';
import type { DataISO } from '@/domain/types/finance';
import { deslocarDiasCivil } from './date';
import { formatarMoedaBRL } from './money';

/** Alertas do período, deduplicados por motivo, sem notificações externas ou inferência. */
export function montarAlertasFinanceiros(input: {
  mercado: AvaliacaoLimite;
  cartoes: AvaliacaoLimite;
  categorias: ReturnType<typeof resumirOrcamentos>;
  horizonte: ReturnType<typeof calcularHorizonteFinanceiro>;
  meta: ReturnType<typeof calcularMetaInvestimento>;
  agenda: ReturnType<typeof montarAgendaMensal>;
  ref: DataISO;
  encerrado: boolean;
  reposicao: number;
}) {
  const alertas: { id: string; texto: string; tom: 'warning' | 'danger' | 'positive' }[] =
    [];
  const limite = (id: string, nome: string, a: AvaliacaoLimite) => {
    if (['proximo', 'atingido', 'excedido'].includes(a.estado))
      alertas.push({
        id,
        texto: `${nome}: ${a.rotulo} (${a.percentual}%).`,
        tom: a.estado === 'proximo' ? 'warning' : 'danger',
      });
  };
  limite('mercado', 'Mercado', input.mercado);
  limite('cartoes', 'Cartões', input.cartoes);
  const excedidas = input.categorias.filter(
    (c) => c.categoria.id !== 'cat-mercado' && c.avaliacao.estado === 'excedido'
  );
  if (excedidas.length)
    alertas.push({
      id: 'categoria',
      texto: `${excedidas.length} categoria(s) acima do orçamento: ${excedidas.map((c) => c.categoria.nome).join(', ')}.`,
      tom: 'danger',
    });
  const vencidas = input.agenda.filter(
    (a) => a.status === 'atrasado' && a.tipo !== 'receita'
  );
  if (vencidas.length)
    alertas.push({
      id: 'vencidas',
      texto: `${vencidas.length} conta(s) vencida(s) no período.`,
      tom: 'danger',
    });
  const proximas = input.agenda.filter(
    (a) =>
      a.tipo !== 'receita' &&
      a.status === 'pendente' &&
      a.data >= input.ref &&
      a.data <= deslocarDiasCivil(input.ref, 7)
  );
  if (proximas.length)
    alertas.push({
      id: 'vencimentos',
      texto: `${proximas.length} vencimento(s) nos próximos sete dias.`,
      tom: 'warning',
    });
  if (input.horizonte.saldoProjetado < 0)
    alertas.push({
      id: 'saldo',
      texto: 'Projeção para o fim do mês indica saldo insuficiente.',
      tom: 'danger',
    });
  if (
    input.horizonte.disponivelAteProximo !== null &&
    input.horizonte.disponivelAteProximo < 0
  )
    alertas.push({
      id: 'risco-reserva',
      texto:
        'Caixa livre insuficiente antes do próximo recebimento; há risco de recorrer à reserva.',
      tom: 'danger',
    });
  if (input.meta.pendente > 0)
    alertas.push({
      id: 'investimento',
      texto: `Investimento obrigatório pendente: ${formatarMoedaBRL(input.meta.pendente)}.`,
      tom: 'warning',
    });
  if (input.encerrado && input.meta.metaPrevista > input.meta.aplicado)
    alertas.push({
      id: 'meta',
      texto: 'Meta mensal prevista não atingida no período encerrado.',
      tom: 'warning',
    });
  else if (input.meta.metaPrevista > 0 && input.meta.aplicado >= input.meta.metaPrevista)
    alertas.push({
      id: 'meta',
      texto: 'Meta mensal de aporte atingida.',
      tom: 'positive',
    });
  if (input.reposicao > 0)
    alertas.push({
      id: 'reposicao',
      texto: `Reposição da reserva pendente: ${formatarMoedaBRL(input.reposicao)}.`,
      tom: 'warning',
    });
  return alertas;
}
