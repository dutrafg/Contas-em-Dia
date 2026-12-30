import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarReceita } from '@/data/repositories/receitaRepository';
import {
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import {
  criarCartao,
  registrarCompraCartao,
  pagarFatura,
} from '@/data/repositories/cartaoRepository';
import {
  definirMetaAnual,
  atualizarConfiguracao,
} from '@/data/repositories/configuracaoRepository';
import { calcularMetaInvestimento } from '@/domain/finance/metas';
import { calcularHorizonteFinanceiro } from '@/domain/finance/projecoes';
import { limiteCategoria, resumirOrcamentos } from '@/domain/finance/orcamentos';
import { calcularComparacoes } from '@/domain/finance/comparacoes';
import { montarAlertasFinanceiros } from '@/domain/finance/alertas';
import { avaliarLimite } from '@/domain/finance/limites';
import { existeLancamentoSemelhante, sugerirCategoria } from '@/domain/finance/sugestoes';
import { calcularFechamentoMensal } from '@/domain/finance/fechamentoMensal';
import { gerarRelatorioPdf } from '@/services/relatorioPdf';
import { gerarRelatorioMensal } from '@/domain/finance/relatorioMensal';
import { exportarBackupJson, restaurarBackupSeguro } from '@/services/backupService';

describe('R63–R70: planejamento integrado, valores em centavos', () => {
  it('reconcilia compras, orçamento, caixa, reserva, relatório e restauração de meta anual', async () => {
    const db = criarBancoIsolado('r70_planejamento' + Date.now()),
      dest = criarBancoIsolado('r70_restore' + Date.now());
    try {
      await inicializarBancoLocal(db);
      await criarReceita(
        {
          descricao: 'Salário',
          origem: 'salario',
          valorCentavos: 300000,
          dataPrevista: '2027-01-05',
          dataRecebimento: '2027-01-05',
          situacao: 'recebida',
        },
        db
      );
      await criarReceita(
        {
          descricao: 'Personal',
          origem: 'personal',
          valorCentavos: 50000,
          dataPrevista: '2027-01-25',
          situacao: 'prevista',
        },
        db
      );
      await atualizarConfiguracao({ percentualReservaSalario: 20 }, db);
      const mercado = await criarDespesa(
        {
          descricao: 'Feira',
          valorCentavos: 5000,
          categoriaId: 'cat-mercado',
          data: '2027-01-07',
          formaPagamento: 'pix',
          tipo: 'variavel',
          situacao: 'realizada',
          estabelecimento: 'Mercado São José',
        },
        db
      );
      await criarDespesa(
        {
          descricao: 'Aluguel',
          valorCentavos: 100000,
          categoriaId: 'cat-moradia',
          data: '2027-01-20',
          formaPagamento: 'pix',
          tipo: 'fixa',
          situacao: 'prevista',
        },
        db
      );
      const cartao = await criarCartao(
        {
          nome: 'Cartão',
          instituicao: 'Banco Inter',
          limiteBancarioCentavos: 300000,
          limitePessoalCentavos: 100000,
          diaFechamento: 20,
          diaVencimento: 28,
          cor: '#000000',
        },
        db
      );
      const compra = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Mercado cartão',
          valorTotalCentavos: 9000,
          quantidadeParcelas: 1,
          dataCompra: '2027-01-08',
          categoriaId: 'cat-mercado',
          estabelecimento: 'Mercado São José',
        },
        db
      );
      await definirOrcamentoMensal('2027-01', 'mercado', 10000, undefined, db);
      await definirOrcamentoMensal('2027-01', 'categoria', 12000, 'cat-mercado', db);
      await definirOrcamentoMensal('2027-01', 'categoria', 110000, 'cat-moradia', db);
      await expect(
        definirOrcamentoMensal('2027-01', 'categoria', -1, 'cat-moradia', db)
      ).rejects.toThrow();
      await definirMetaAnual('2027', 120000, db);
      const fatura = await db.faturas.get(compra.parcelas[0]!.faturaId);
      await pagarFatura(fatura!.id, 3000, '2027-01-10', 'pix', db);
      const base = {
        receitas: await db.receitas.toArray(),
        despesas: await db.despesas.toArray(),
        categorias: await db.categorias.toArray(),
        cartoes: await db.cartoes.toArray(),
        comprasCartao: await db.comprasCartao.toArray(),
        faturas: await db.faturas.toArray(),
        parcelasCartao: await db.parcelasCartao.toArray(),
        pagamentosFatura: await db.pagamentosFatura.toArray(),
        reservas: await db.reservas.toArray(),
        aportes: await db.aportes.toArray(),
        resgates: await db.resgates.toArray(),
        orcamentos: await db.orcamentos.toArray(),
      };
      expect(base.orcamentos.filter((o) => o.escopo === 'mercado')).toHaveLength(1);
      expect(limiteCategoria(base.orcamentos, '2027-01', 'cat-mercado')).toBe(12000);
      const orc = resumirOrcamentos(
        base.categorias,
        base.despesas,
        base.orcamentos,
        '2027-01',
        '2027-01-10'
      );
      expect(orc.find((x) => x.categoria.id === 'cat-mercado')?.realizado).toBe(14000);
      expect(orc.find((x) => x.categoria.id === 'cat-moradia')?.previsto).toBe(100000);
      const meta = calcularMetaInvestimento(
        base.receitas,
        base.aportes,
        '2027-01',
        '2027-01-10'
      );
      expect(meta.metaConfirmada).toBe(30000);
      expect(meta.metaPrevista).toBe(45000);
      expect(meta.pendente).toBe(30000);
      const h = calcularHorizonteFinanceiro(base, '2027-01', '2027-01-10');
      expect(h.saldoAtual).toBe(292000);
      expect(h.saldoAntesCompromissos).toBe(262000);
      expect(h.proximo).toBe('2027-01-25');
      expect(h.compromissos).toBe(106000);
      expect(h.saldoProjetado).toBe(191000);
      expect(h.disponivelAteProximo).toBe(162000);
      const alertas = montarAlertasFinanceiros({
        mercado: avaliarLimite(14000, 12000),
        cartoes: avaliarLimite(9000, 100000),
        categorias: orc,
        horizonte: h,
        meta,
        agenda: [],
        ref: '2027-01-10',
        encerrado: false,
        reposicao: 100,
      });
      expect(alertas.map((a) => a.id)).toEqual(['mercado', 'investimento', 'reposicao']);
      expect(sugerirCategoria(base.despesas, '', 'mercado sao jose')).toBe('cat-mercado');
      expect(
        existeLancamentoSemelhante(base, {
          modo: 'despesa',
          descricao: ' Feira ',
          valor: mercado.valorCentavos,
          data: mercado.data,
          categoriaId: mercado.categoriaId,
          forma: 'pix',
        })
      ).toBe(true);
      const cmp = calcularComparacoes(base, '2027-01', '2027-01-10');
      expect(cmp.grupos.mes.despesas).toBe(14000);
      expect(cmp.grupos.anterior.registros).toBe(0);
      const fechamento = calcularFechamentoMensal({ competencia: '2027-01', ...base });
      expect(fechamento.despesasPagasCentavos).toBe(8000);
      const rel = gerarRelatorioMensal({
        fechamento,
        orcamentos: orc,
        meta,
        patrimonio: 0,
        retiradas: 0,
        reposicoes: 0,
        ref: '2027-01-10',
      });
      expect(rel).toContain('Resultado de caixa do mês');
      expect(rel).toMatch(/R\$\s*80,00/);
      const modelo = {
        fechamento,
        orcamentos: orc,
        meta,
        patrimonio: 0,
        retiradas: 0,
        reposicoes: 0,
        ref: '2027-01-10',
      };
      const pdf = gerarRelatorioPdf(modelo);
      expect(pdf.output()).toContain('R$ 80,00');
      expect(pdf.getNumberOfPages()).toBe(3);
      expect(pdf.output()).toContain('Fluxo de caixa e aportes');
      expect(pdf.output()).toContain('Compras realizadas por categoria');
      expect(pdf.output()).toContain('Progresso da meta prevista');
      const vazio = gerarRelatorioPdf({
        ...modelo,
        fechamento: { ...fechamento, porCategoria: [] },
        orcamentos: [],
        meta: { ...meta, metaPrevista: 0, progresso: 0, taxaGuardada: null },
      });
      expect(vazio.getNumberOfPages()).toBe(3);
      expect(vazio.output()).toContain('Sem compras registradas');
      expect(vazio.output()).toContain('Sem meta');
      const superado = gerarRelatorioPdf({
        ...modelo,
        meta: { ...meta, metaPrevista: 100, aplicado: 150, progresso: 150 },
        fechamento: {
          ...fechamento,
          porCategoria: Array.from({ length: 7 }, (_, i) => ({
            categoriaId: 'teste-' + i,
            nome: 'Teste ' + i,
            totalCentavos: 100,
            percentual: 14,
          })),
        },
      });
      expect(superado.output()).toContain('150%');
      expect(superado.output()).toContain('Demais categorias');
      const categorias = Array.from({ length: 85 }, (_, i) => ({
        ...orc[0]!,
        categoria: {
          ...orc[0]!.categoria,
          nome: `Categoria teste ${i} - nome longo para quebra de linha`,
        },
        realizado: 100,
      }));
      const longo = gerarRelatorioPdf({ ...modelo, orcamentos: categorias });
      expect(longo.getNumberOfPages()).toBeGreaterThan(3);
      expect(longo.output()).toContain('Categoria teste 84');

      await inicializarBancoLocal(dest);
      const backup = await exportarBackupJson(db);
      await restaurarBackupSeguro(backup, dest);
      expect(
        (await dest.configuracoes.get('principal'))?.metasAnuaisCentavos?.['2027']
      ).toBe(120000);
      expect(await dest.despesas.toArray()).toEqual(await db.despesas.toArray());
    } finally {
      await db.delete();
      await dest.delete();
    }
  });
});
