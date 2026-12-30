import { jsPDF } from 'jspdf';
import { formatarMoedaBRL } from '@/domain/finance/money';
import { formatarCompetenciaBR, formatarDataBR } from '@/domain/finance/date';
import {
  indicadoresRelatorio,
  type DadosRelatorioMensal,
} from '@/domain/finance/relatorioMensal';

const C = {
  dark: '#123C43',
  teal: '#117C79',
  ink: '#19323C',
  muted: '#526773',
  line: '#DFE7E9',
  pale: '#F3F7F7',
  mint: '#E8F5F0',
  green: '#16734D',
  red: '#A93842',
  amber: '#9B621B',
  white: '#FFFFFF',
};
const L = 16,
  R = 194,
  W = R - L,
  BOTTOM = 273;
const PALETA = ['#117C79', '#315C8C', '#A16A32', '#825C9D', '#64816A', '#8596A0'];

/** Relatório vetorial A4, offline, com os indicadores dos motores financeiros existentes. */
export function gerarRelatorioPdf(input: DadosRelatorioMensal): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: false });
  const f = input.fechamento,
    m = input.meta;
  const periodo = formatarCompetenciaBR(f.competencia);
  const dinheiro = (v: number) => formatarMoedaBRL(v).replace(/\u00a0/g, ' ');
  const pct = (v: number) =>
    v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const indicadores = indicadoresRelatorio(input);

  function fonte(size: number, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
  }
  function texto(
    s: string,
    x: number,
    y: number,
    size = 10,
    cor = C.ink,
    bold = false,
    align: 'left' | 'right' | 'center' = 'left',
    largura?: number
  ) {
    fonte(size, bold);
    if (largura)
      doc.setFontSize(
        Math.min(size, (size * largura) / Math.max(largura, doc.getTextWidth(s)))
      );
    doc.setTextColor(cor);
    doc.text(s, x, y, { align });
  }
  function bloco(x: number, y: number, w: number, h: number, cor: string, borda = cor) {
    doc.setFillColor(cor);
    doc.setDrawColor(borda);
    doc.setLineWidth(0.22);
    doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');
  }
  function linha(x: number, y: number, x2: number, y2 = y) {
    doc.setDrawColor(C.line);
    doc.setLineWidth(0.22);
    doc.line(x, y, x2, y2);
  }
  function nota(s: string, y: number, largura = W, x = L) {
    fonte(8.5);
    const linhas = doc.splitTextToSize(s, largura) as string[];
    linhas.forEach((l, i) => texto(l, x, y + i * 4, 8.5, C.muted));
  }
  function cabecalho(titulo: string, subtitulo: string, nova = true) {
    if (nova) doc.addPage();
    doc.setFillColor(C.dark);
    doc.rect(0, 0, 210, 37, 'F');
    doc.setFillColor('#8DD6C4');
    doc.roundedRect(L, 8, 3, 8, 1, 1, 'F');
    texto('CONTAS EM DIA  /  2027', L + 6, 13.5, 9, '#C4EBE2', true);
    texto(periodo, R, 13.5, 10, C.white, true, 'right');
    texto(titulo, L, 24, 21, C.white, true);
    texto(subtitulo, L, 32, 9, '#DEF0EE');
    texto('Corte: ' + formatarDataBR(input.ref), R, 32, 9, '#DEF0EE', false, 'right');
  }
  function secao(titulo: string, y: number) {
    texto(titulo, L, y, 13, C.dark, true);
  }
  function card(
    x: number,
    y: number,
    w: number,
    rotulo: string,
    valor: number,
    cor: string,
    fundo = C.pale
  ) {
    bloco(x, y, w, 26, fundo, C.line);
    texto(rotulo, x + 4, y + 8, 9, C.muted, false, 'left', w - 8);
    texto(dinheiro(valor), x + 4, y + 19, 17, cor, true, 'left', w - 8);
  }
  function tabelaLinhas(rows: [string, number][], y: number) {
    rows.forEach(([rotulo, valor], i) => {
      if (i % 2 === 0) {
        doc.setFillColor(C.pale);
        doc.rect(L, y, W, 8.3, 'F');
      }
      texto(rotulo, L + 3, y + 5.5, 9.3, C.muted, false, 'left', 126);
      texto(dinheiro(valor), R - 3, y + 5.5, 10, C.ink, true, 'right', 45);
      y += 8.3;
    });
    return y;
  }
  function trilho(
    x: number,
    y: number,
    w: number,
    h: number,
    proporcao: number,
    cor: string
  ) {
    doc.setFillColor(C.line);
    doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F');
    const preenchimento = w * Math.max(0, Math.min(1, proporcao));
    if (preenchimento > 0) {
      doc.setFillColor(cor);
      const raio = Math.min(h / 2, preenchimento / 2);
      doc.roundedRect(x, y, preenchimento, h, raio, raio, 'F');
    }
  }
  function encurtar(s: string, largura: number) {
    fonte(9);
    if (doc.getTextWidth(s) <= largura) return s;
    let t = s;
    while (t.length && doc.getTextWidth(t + '...') > largura) t = t.slice(0, -1);
    return t + '...';
  }

  // Visão geral: gráfico com escala comum, valores exatos e comparativo real.
  cabecalho(
    'Relatório financeiro mensal',
    'Visão geral do caixa e dos compromissos',
    false
  );
  const cw = (W - 8) / 3;
  card(L, 45, cw, 'Receitas recebidas', f.receitasRecebidasCentavos, C.green, C.mint);
  card(L + cw + 4, 45, cw, 'Despesas pagas', f.despesasPagasCentavos, C.red);
  card(
    L + 2 * (cw + 4),
    45,
    cw,
    'Resultado de caixa',
    f.resultadoCaixaMesCentavos,
    f.resultadoCaixaMesCentavos < 0 ? C.red : C.dark
  );
  bloco(L, 78, W, 71, C.white, C.line);
  texto('Fluxo de caixa e aportes', L + 5, 87, 12, C.dark, true);
  texto('Valores em reais', L + 5, 93, 8.5, C.muted);
  const series = [
    ['Receitas', f.receitasRecebidasCentavos, C.teal],
    ['Despesas', f.despesasPagasCentavos, C.red],
    ['Aportes', f.aportesMesCentavos, '#315C8C'],
  ] as const;
  const maior = Math.max(0, ...series.map((s) => s[1]));
  const escala = Math.max(100, maior);
  const gx = 47,
    gw = 105;
  for (let i = 0; i <= 4; i++) {
    const x = gx + (gw * i) / 4;
    linha(x, 99, x, 136);
    texto(
      i === 0
        ? '0'
        : ((escala * i) / 400).toLocaleString('pt-BR', { maximumFractionDigits: 2 }),
      x,
      143,
      7,
      C.muted,
      false,
      'center',
      24
    );
  }
  series.forEach(([nome, valor, cor], i) => {
    const yy = 101 + i * 12;
    texto(nome, L + 5, yy + 4.4, 9, C.muted);
    if (valor > 0) {
      doc.setFillColor(cor);
      doc.rect(gx, yy, (gw * valor) / escala, 6.3, 'F');
    }
    texto(dinheiro(valor), R - 5, yy + 4.5, 9.4, C.ink, true, 'right', 35);
  });
  secao('Fechamento por competência', 160);
  const yCaixa = tabelaLinhas(
    [
      ...indicadores.slice(0, 5),
      ['Receitas previstas', f.receitasPrevistasCentavos],
      ['Compromissos pendentes', f.compromissosPendentesCentavos],
    ],
    165
  );
  bloco(L, yCaixa + 5, W, 28, C.pale);
  texto('Comparação com o mês anterior', L + 4, yCaixa + 12, 10, C.dark, true);
  const delta = (n: number | null) =>
    n === null
      ? 'Sem comparação'
      : (n > 0 ? '+ ' : n < 0 ? '- ' : '') + dinheiro(Math.abs(n));
  texto('Receitas', L + 4, yCaixa + 19, 8.5, C.muted);
  texto(
    delta(f.variacaoReceitasMesAnteriorCentavos),
    L + 4,
    yCaixa + 25,
    11,
    C.ink,
    true
  );
  texto('Despesas pagas', L + W / 2 + 4, yCaixa + 19, 8.5, C.muted);
  texto(
    delta(f.variacaoDespesasMesAnteriorCentavos),
    L + W / 2 + 4,
    yCaixa + 25,
    11,
    C.ink,
    true
  );
  nota(
    'Mercado e cartões são indicadores de controle; não somar novamente às despesas de caixa. Resgates são transferências, não renda.',
    yCaixa + 40
  );

  // Composição por compra: não confundir com pagamentos de faturas.
  cabecalho('Despesas e orçamento', 'Distribuição das compras e controle de limites');
  const categorias = f.porCategoria
    .filter((c) => c.totalCentavos > 0)
    .sort((a, b) => b.totalCentavos - a.totalCentavos);
  const totalCompras = categorias.reduce((s, c) => s + c.totalCentavos, 0);
  const fatias = categorias
    .slice(0, 5)
    .map((c) => ({ nome: c.nome, valor: c.totalCentavos }));
  if (categorias.length > 5)
    fatias.push({
      nome: 'Demais categorias',
      valor: categorias.slice(5).reduce((s, c) => s + c.totalCentavos, 0),
    });
  bloco(L, 45, W, 77, C.white, C.line);
  texto('Compras realizadas por categoria', L + 5, 54, 12, C.dark, true);
  const cx = 54,
    cy = 88,
    raio = 26;
  doc.setFillColor(C.line);
  doc.circle(cx, cy, raio, 'F');
  let angulo = -Math.PI / 2;
  fatias.forEach((fatia, i) => {
    const fim = angulo + (2 * Math.PI * fatia.valor) / totalCompras;
    const pontos: [number, number][] = [[cx, cy]];
    const passos = Math.max(2, Math.ceil((fim - angulo) * 30));
    for (let j = 0; j <= passos; j++) {
      const a = angulo + ((fim - angulo) * j) / passos;
      pontos.push([cx + raio * Math.cos(a), cy + raio * Math.sin(a)]);
    }
    doc.setFillColor(PALETA[i]!);
    doc.lines(
      pontos.slice(1).map((p, n) => [p[0] - pontos[n]![0], p[1] - pontos[n]![1]]),
      cx,
      cy,
      [1, 1],
      'F',
      true
    );
    angulo = fim;
  });
  doc.setFillColor(C.white);
  doc.circle(cx, cy, 17.5, 'F');
  texto('Total compras', cx, cy - 2, 8, C.muted, false, 'center');
  texto(dinheiro(totalCompras), cx, cy + 4.5, 13, C.dark, true, 'center', 31);
  if (!fatias.length) texto('Sem compras registradas no período.', 88, 88, 9, C.muted);
  fatias.forEach((fatia, i) => {
    const yy = 67 + 8.3 * i;
    doc.setFillColor(PALETA[i]!);
    doc.roundedRect(87, yy - 3.5, 3.4, 3.4, 0.6, 0.6, 'F');
    texto(encurtar(fatia.nome, 48), 93, yy, 9, C.ink);
    texto(dinheiro(fatia.valor), 172, yy, 9, C.ink, true, 'right', 29);
    texto(
      pct((fatia.valor / totalCompras) * 100),
      189,
      yy,
      9,
      C.muted,
      false,
      'right',
      15
    );
    linha(93, yy + 2.1, 189);
  });
  nota(
    'Distribuição pela data da compra, incluindo compras no cartão. Não equivale às despesas pagas em caixa; não somar às faturas.',
    128
  );
  secao('Orçamento por categoria', 142);
  nota('Uso = realizado / limite. Previsto ainda não é realizado.', 148);
  let y = 152;
  function cabecalhoTabela() {
    bloco(L, y, W, 8, C.dark);
    texto('Categoria', L + 3, y + 5.4, 8.5, C.white, true);
    for (const [rotulo, x] of [
      ['Limite', 94],
      ['Realizado', 130],
      ['Previsto', 165],
      ['Uso', 191],
    ] as const)
      texto(rotulo, x, y + 5.4, 8.5, C.white, true, 'right');
    y += 9;
  }
  function continuarTabela() {
    cabecalho(
      'Orçamento por categoria',
      'Continuação dos limites e compras por categoria'
    );
    y = 46;
    cabecalhoTabela();
  }
  cabecalhoTabela();
  const orcamentos = input.orcamentos.filter(
    (o) => o.realizado || o.previsto || o.avaliacao.limiteCentavos
  );
  if (!orcamentos.length) {
    texto('Nenhum orçamento ou compra nesta competência.', L + 3, y + 7, 10, C.muted);
    y += 12;
  }
  orcamentos.forEach((o, indice) => {
    fonte(9);
    const linhas = doc.splitTextToSize(o.categoria.nome, 46) as string[];
    // Segmentos mantêm o nome integral, inclusive em categorias excepcionalmente longas.
    for (let i = 0; i < linhas.length;) {
      if (y + 12 > BOTTOM) continuarTabela();
      const qtd = Math.max(
        1,
        Math.min(linhas.length - i, Math.floor((BOTTOM - y - 5) / 4))
      );
      const altura = Math.max(11, qtd * 4 + 5);
      if (indice % 2 === 0) {
        doc.setFillColor(C.pale);
        doc.rect(L, y, W, altura, 'F');
      }
      linhas.slice(i, i + qtd).forEach((l, n) => texto(l, L + 3, y + 4.8 + n * 4, 9));
      if (i === 0) {
        texto(
          dinheiro(o.avaliacao.limiteCentavos),
          94,
          y + 5,
          8.5,
          C.muted,
          false,
          'right',
          28
        );
        texto(dinheiro(o.realizado), 130, y + 5, 8.5, C.ink, true, 'right', 33);
        texto(dinheiro(o.previsto), 165, y + 5, 8.5, C.muted, false, 'right', 32);
        const p = o.avaliacao.percentual;
        const cor =
          o.avaliacao.tom === 'danger'
            ? C.red
            : o.avaliacao.tom === 'caution'
              ? '#B26426'
              : o.avaliacao.tom === 'warning'
                ? C.amber
                : o.avaliacao.tom === 'neutral'
                  ? C.muted
                  : C.teal;
        texto(
          o.avaliacao.limiteCentavos > 0 ? pct(p) : 'Sem limite',
          191,
          y + 5,
          8,
          cor,
          true,
          'right',
          22
        );
        if (o.avaliacao.limiteCentavos > 0) trilho(171, y + 7, 20, 1.5, p / 100, cor);
      }
      y += altura;
      linha(L, y, R);
      i += qtd;
    }
  });

  // Reserva e investimentos: progresso da meta prevista, sem inferir rendimentos.
  cabecalho('Reservas e investimentos', 'Patrimônio, metas e movimentos de reserva');
  bloco(L, 45, W, 29, C.dark);
  texto('Patrimônio no corte (confirmado/estimado)', L + 6, 54, 9.5, '#C4EBE2');
  texto(dinheiro(input.patrimonio), L + 6, 67, 23, C.white, true, 'left', W - 12);
  card(L, 81, cw, 'Meta prevista', m.metaPrevista, C.dark);
  card(L + cw + 4, 81, cw, 'Aportado', m.aplicado, C.green, C.mint);
  card(
    L + 2 * (cw + 4),
    81,
    cw,
    'Pendente da meta confirmada',
    m.pendente,
    m.pendente > 0 ? C.amber : C.green
  );
  bloco(L, 114, W, 36, C.white, C.line);
  texto('Progresso da meta prevista', L + 5, 123, 11, C.dark, true);
  texto(
    m.metaPrevista > 0 ? pct(m.progresso) : 'Sem meta',
    R - 5,
    126,
    19,
    C.teal,
    true,
    'right',
    45
  );
  trilho(L + 5, 129, W - 10, 4.3, m.metaPrevista > 0 ? m.progresso / 100 : 0, C.teal);
  texto('0%', L + 5, 138, 8, C.muted);
  texto('100% da meta', R - 5, 138, 8, C.muted, false, 'right');
  texto(
    'Taxa guardada sobre receitas recebidas: ' +
      (m.taxaGuardada === null ? 'Sem receitas' : pct(m.taxaGuardada)),
    L + 5,
    146,
    9,
    C.ink,
    true
  );
  secao('Movimentações e obrigações', 160);
  const yInv = tabelaLinhas(
    [
      ['Meta confirmada', m.metaConfirmada],
      ...indicadores
        .slice(5)
        .filter(
          ([nome]) =>
            nome !== 'Meta de investimento prevista' &&
            nome !== 'Patrimônio no corte (confirmado/estimado)'
        ),
      ['Reserva pendente total', f.reservaPendenteCentavos],
    ],
    165
  );
  nota(
    'Metas respeitam os percentuais históricos de cada receita. Estimativas de CDB atrelado ao CDI não são rendimentos garantidos.',
    yInv + 8
  );

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    linha(L, 282, R);
    texto('CONTAS EM DIA  /  Relatório mensal', L, 287.5, 8, C.muted, true);
    texto('Gerado localmente', 105, 287.5, 8, C.muted, false, 'center');
    texto(i + ' / ' + total, R, 287.5, 8, C.muted, true, 'right');
  }
  doc.setProperties({
    title: 'Contas em Dia - Relatório mensal ' + f.competencia,
    author: 'Contas em Dia 2027',
  });
  return doc;
}
