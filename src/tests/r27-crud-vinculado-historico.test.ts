import { describe, expect, it } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  criarCartao,
  estornarParcialCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import {
  atualizarDespesa,
  duplicarDespesa,
  excluirDespesa,
} from '@/data/repositories/despesaRepository';

describe('R27 — CRUD vinculado, preservação de origem e diário de eventos (A05/A09; B08/B12/B19/B20)', () => {
  it('A05/B08/B19: editar metadados de compra parcialmente estornada preserva valor original e registra evento datado', async () => {
    const db = criarBancoIsolado('r27-a05-estorno-parcial');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();
      const cartao = await criarCartao(
        {
          nome: 'Inter R27',
          instituicao: 'Banco Inter',
          limiteBancarioCentavos: 500_000,
          limitePessoalCentavos: 200_000,
          diaFechamento: 10,
          diaVencimento: 17,
          cor: '#007AFF',
        },
        db
      );

      const { compra } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Compra Loja X',
          valorTotalCentavos: 100_000,
          quantidadeParcelas: 2,
          dataCompra: '2027-02-05',
          categoriaId: categorias[0]!.id,
        },
        db
      );

      // Estorno parcial datado de R$ 300,00 -> despesa vinculada fica com líquido R$ 700,00
      await estornarParcialCompraCartao(compra.id, 30_000, db, '2027-02-08');
      const despesaAntes = (await db.despesas.filter((d) => d.compraCartaoId === compra.id).first())!;
      expect(despesaAntes.valorCentavos).toBe(70_000);

      // A05: Editar apenas descrição e categoria via despesa vinculada NÃO deve falhar nem reescrever o valor original (100.000)
      const despesaEditada = await atualizarDespesa(
        {
          ...despesaAntes,
          descricao: 'Compra Loja X (2x) - Ajustada',
          categoriaId: categorias[1]!.id,
          estabelecimento: 'Loja X Oficial',
        },
        db
      );
      expect(despesaEditada.valorCentavos).toBe(70_000);
      expect(despesaEditada.categoriaId).toBe(categorias[1]!.id);

      const compraDepois = (await db.comprasCartao.get(compra.id))!;
      expect(compraDepois.valorTotalCentavos).toBe(100_000);
      expect(compraDepois.valorEstornadoCentavos).toBe(30_000);
      expect(compraDepois.historicoEventos?.length).toBe(2);
      expect(compraDepois.historicoEventos?.[0]?.tipo).toBe('estorno_parcial');
      expect(compraDepois.historicoEventos?.[0]?.data).toBe('2027-02-08');
      expect(compraDepois.historicoEventos?.[1]?.tipo).toBe('edicao_metadados');

      // Tentar alterar o VALOR de compra já parcialmente estornada deve ser bloqueado
      await expect(
        atualizarDespesa(
          {
            ...despesaEditada,
            valorCentavos: 80_000,
          },
          db
        )
      ).rejects.toThrow(/valor original deve ser preservado/i);

      // Tentar alterar data/forma isoladamente deve ser bloqueado com orientação clara
      await expect(
        atualizarDespesa(
          {
            ...despesaEditada,
            data: '2027-02-15',
          },
          db
        )
      ).rejects.toThrow(/não podem ser alteradas isoladamente/i);
    } finally {
      await db.delete();
    }
  });

  it('B19/B20: protege concorrência entre abas, duplicação e bloqueio de exclusão após pagamento', async () => {
    const db = criarBancoIsolado('r27-b19-b20-concorrencia');
    try {
      await inicializarBancoLocal(db);
      const categorias = await db.categorias.toArray();
      const cartao = await criarCartao(
        {
          nome: 'Card Concorrência',
          instituicao: 'Inter',
          limiteBancarioCentavos: 300_000,
          limitePessoalCentavos: 100_000,
          diaFechamento: 10,
          diaVencimento: 17,
          cor: '#007AFF',
        },
        db
      );

      const { compra, parcelas } = await registrarCompraCartao(
        {
          cartaoId: cartao.id,
          descricao: 'Supermercado',
          valorTotalCentavos: 40_000,
          quantidadeParcelas: 1,
          dataCompra: '2027-03-04',
          categoriaId: categorias[2]!.id,
        },
        db
      );

      const despesaAba1 = (await db.despesas.filter((d) => d.compraCartaoId === compra.id).first())!;
      const despesaAba2 = { ...despesaAba1 };

      // Aba 1 edita primeiro
      await atualizarDespesa({ ...despesaAba1, descricao: 'Supermercado Central' }, db);

      // Aba 2 tenta editar com timestamp desatualizado -> bloqueio de corrida (B20)
      await expect(
        atualizarDespesa({ ...despesaAba2, descricao: 'Supermercado Antigo' }, db)
      ).rejects.toThrow(/outra aba/i);

      // Duplicar compra vinculada cria nova compra independente
      const copia = await duplicarDespesa(despesaAba1.id, db);
      expect(copia.compraCartaoId).toBeDefined();
      expect(copia.compraCartaoId).not.toBe(compra.id);

      // Pagar fatura e verificar bloqueio de exclusão da compra paga
      await pagarFatura(parcelas[0]!.faturaId, 40_000, '2027-03-17', 'pix', db);
      await expect(excluirDespesa(despesaAba1.id, db)).rejects.toThrow(/pagamento registrado/i);
    } finally {
      await db.delete();
    }
  });
});
