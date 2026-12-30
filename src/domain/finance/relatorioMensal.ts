import { formatarMoedaBRL } from './money';
import type { ResumoFechamentoMensal } from './fechamentoMensal';
import type { resumirOrcamentos } from './orcamentos';
import type { calcularMetaInvestimento } from './metas';

export interface DadosRelatorioMensal {
  fechamento: ResumoFechamentoMensal;
  orcamentos: ReturnType<typeof resumirOrcamentos>;
  meta: ReturnType<typeof calcularMetaInvestimento>;
  patrimonio: number;
  retiradas: number;
  reposicoes: number;
  ref: string;
}

/** Indicadores compartilhados pelo relatório de impressão e pelo PDF. */
export function indicadoresRelatorio(input: DadosRelatorioMensal): [string, number][] {
  const { fechamento: f, meta } = input;
  return [
    ['Receitas recebidas', f.receitasRecebidasCentavos],
    ['Despesas pagas (inclui faturas)', f.despesasPagasCentavos],
    ['Resultado de caixa do mês', f.resultadoCaixaMesCentavos],
    ['Mercado (compras)', f.gastoMercadoCentavos],
    ['Cartões (faturas)', f.gastoCartoesCentavos],
    ['Reserva obrigatória', f.reservaObrigatoriaCentavos],
    ['Aportes realizados', f.aportesMesCentavos],
    ['Resgates líquidos', f.resgatesMesCentavos],
    ...(f.transferenciasEmergenciaCentavos !== 0
      ? [
          [
            'Transferências da reserva externa (líquidas)',
            f.transferenciasEmergenciaCentavos,
          ] as [string, number],
        ]
      : []),
    ['Meta de investimento prevista', meta.metaPrevista],
    ['Patrimônio no corte (confirmado/estimado)', input.patrimonio],
    ['Retiradas da reserva registradas no mês', input.retiradas],
    ['Reposições vinculadas às retiradas do mês (acumuladas)', input.reposicoes],
  ];
}

/** HTML local autocontido para impressão; textos do usuário escapados e números reconciliados. */
export function gerarRelatorioMensal(input: DadosRelatorioMensal): string {
  const { fechamento: f, orcamentos } = input;
  const esc = (s: string) =>
    s.replace(
      /[&<>"']/g,
      (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c
    );
  const dinheiro = (v: number) => esc(formatarMoedaBRL(v));
  const itens = indicadoresRelatorio(input);
  const linhas = itens
    .map(([nome, valor]) => `<tr><th>${esc(nome)}</th><td>${dinheiro(valor)}</td></tr>`)
    .join('');
  const tabela = orcamentos
    .filter((o) => o.realizado || o.previsto || o.avaliacao.limiteCentavos)
    .map(
      (o) =>
        `<tr><th>${esc(o.categoria.nome)}</th><td>${dinheiro(o.avaliacao.limiteCentavos)}</td><td>${dinheiro(o.realizado)}</td><td>${dinheiro(o.previsto)}</td><td>${o.avaliacao.limiteCentavos > 0 ? `<div class="trilho"><i style="width:${Math.max(0, Math.min(100, o.avaliacao.percentual))}%"></i></div>${o.avaliacao.percentual}%` : 'Sem limite'}</td></tr>`
    )
    .join('');
  const max = Math.max(
    1,
    f.receitasRecebidasCentavos,
    f.despesasPagasCentavos,
    f.aportesMesCentavos
  );
  const barras = [
    ['Receitas', f.receitasRecebidasCentavos],
    ['Despesas', f.despesasPagasCentavos],
    ['Aportes', f.aportesMesCentavos],
  ]
    .map(
      ([n, v]) =>
        `<p>${n}: ${dinheiro(Number(v))}</p><div class="trilho"><i style="width:${Math.max(0, Math.min(100, (Number(v) / max) * 100))}%"></i></div>`
    )
    .join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contas em Dia · Relatório ${esc(f.competencia)}</title><style>body{font:14px system-ui,sans-serif;color:#19232d;max-width:850px;margin:25px auto;padding:0 16px}header{border-bottom:3px solid #0071e3;padding-bottom:10px}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border-bottom:1px solid #e3e7eb;padding:8px;text-align:right}th:first-child{text-align:left}h1{font-size:24px}h2{font-size:17px}.trilho{background:#e5e7eb;height:8px;border-radius:4px;overflow:hidden}.trilho i{display:block;background:#0071e3;height:100%}tr{break-inside:avoid}button{padding:10px 16px;background:#0071e3;color:white;border:0;border-radius:8px}@media print{button{display:none}body{margin:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><header><h1>Contas em Dia · Relatório financeiro</h1><p>Competência ${esc(f.competencia)} · corte de orçamento/patrimônio ${esc(input.ref)}</p></header><button onclick="window.print()">Imprimir / Salvar PDF</button><h2>Fechamento por competência</h2><table>${linhas}</table><p>Mercado e cartões são indicadores de controle; não se somam novamente ao gasto de caixa. Fechamento, orçamento e patrimônio usam data de corte. Resgates são transferências, não renda. Valores de CDB estimados não são garantidos.</p><h2>Receitas, despesas e aportes</h2>${barras}<h2>Orçamento por categoria (data da compra)</h2><table><thead><tr><th>Categoria</th><th>Limite</th><th>Realizado</th><th>Previsto</th><th>Progresso</th></tr></thead><tbody>${tabela || '<tr><td colspan="5">Nenhum registro.</td></tr>'}</tbody></table><p>Documento local, gerado a partir dos registros do usuário.</p></body></html>`;
}
