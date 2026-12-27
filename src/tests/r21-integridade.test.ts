import { expect, it, vi } from 'vitest';
import { criarBancoIsolado, ContasDatabase } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import { criarDespesa } from '@/data/repositories/despesaRepository';
import { criarReceita } from '@/data/repositories/receitaRepository';
import { tentarAtualizarCdiPublico } from '@/data/repositories/configuracaoRepository';
import {
  obterRevisaoBanco,
  restaurarBackupSeguro,
  exportarBackupJson,
  validarBackupJson,
} from '@/services/backupService';

it('B14/B20: outra conexão grava receita ou despesa depois da confirmação; restauração rejeitada', async () => {
  const a = criarBancoIsolado('r21-conc'),
    b = new ContasDatabase(a.name);
  try {
    await inicializarBancoLocal(a);
    const backup = await exportarBackupJson(a),
      rev = await obterRevisaoBanco(a);
    await criarReceita(
      {
        descricao: 'Salário',
        origem: 'salario',
        valorCentavos: 300000,
        dataPrevista: '2027-01-01',
        situacao: 'recebida',
      },
      b
    );
    await expect(
      restaurarBackupSeguro(backup, a, { revisaoEsperada: rev })
    ).rejects.toThrow(/modificada/);
    const rev2 = await obterRevisaoBanco(a);
    await criarDespesa(
      {
        descricao: 'Mercado',
        valorCentavos: 30000,
        categoriaId: 'cat-mercado',
        data: '2027-01-02',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      b
    );
    await expect(
      restaurarBackupSeguro(backup, a, { revisaoEsperada: rev2 })
    ).rejects.toThrow(/modificada/);
    expect(await a.receitas.count()).toBe(1);
    expect(await a.despesas.count()).toBe(1);
    expect(await obterRevisaoBanco(a)).toBe(rev + 2);
  } finally {
    b.close();
    await a.delete();
  }
});
it('B01/B26: valida relações mesmo com checksum coerente; backup inválido nunca substitui base', async () => {
  const db = criarBancoIsolado('r21-backup');
  try {
    await inicializarBancoLocal(db);
    const d = await criarDespesa(
      {
        descricao: 'Mercado',
        valorCentavos: 30000,
        categoriaId: 'cat-mercado',
        data: '2027-01-02',
        formaPagamento: 'pix',
        tipo: 'variavel',
        situacao: 'realizada',
      },
      db
    );
    await db.despesas.update(d.id, { competencia: '2027-02' });
    const backup = await exportarBackupJson(db);
    expect(validarBackupJson(backup).valido).toBe(false);
    await expect(restaurarBackupSeguro(backup, db)).rejects.toThrow();
    expect(await db.despesas.count()).toBe(1);
  } finally {
    await db.delete();
  }
});
it('B13/B22: série diária oficial simulada na fronteira HTTP, deduplicação e falha offline preservam histórico', async () => {
  const db = criarBancoIsolado('r21-cdi');
  try {
    await inicializarBancoLocal(db);
    const fetchMock = vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes('4389')
              ? [{ data: '15/12/2026', valor: '12.00' }]
              : [
                  { data: '14/12/2026', valor: '0.045' },
                  { data: '15/12/2026', valor: '0.046' },
                ]
          )
        )
    );
    vi.stubGlobal('fetch', fetchMock);
    await tentarAtualizarCdiPublico(db);
    await tentarAtualizarCdiPublico(db);
    const antes = await db.configuracoes.get('principal');
    expect(antes?.serieHistoricaCdi).toHaveLength(2);
    expect(antes?.serieHistoricaCdi?.[1]?.taxaDiariaPercentual).toBe(0.046);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(tentarAtualizarCdiPublico(db)).rejects.toThrow('offline');
    expect(await db.configuracoes.get('principal')).toEqual(antes);
  } finally {
    vi.unstubAllGlobals();
    await db.delete();
  }
});

it('B26 — backup com reflexo duplicado da compra é rejeitado mesmo com checksum coerente', async () => {
  const db = criarBancoIsolado('r21-reflexo');
  try {
    const { criarCartao, registrarCompraCartao } =
      await import('@/data/repositories/cartaoRepository');
    await inicializarBancoLocal(db);
    const c = await criarCartao(
      {
        nome: 'Teste',
        instituicao: 'Banco',
        limiteBancarioCentavos: 999999,
        limitePessoalCentavos: 100000,
        diaFechamento: 31,
        diaVencimento: 5,
        cor: '#fff',
      },
      db
    );
    await registrarCompraCartao(
      {
        cartaoId: c.id,
        descricao: 'Mercado',
        valorTotalCentavos: 10000,
        quantidadeParcelas: 1,
        dataCompra: '2027-01-05',
        categoriaId: 'cat-mercado',
      },
      db
    );
    const d = (await db.despesas.toArray())[0]!;
    await db.despesas.add({ ...d, id: d.id + '-duplicado' });
    expect(validarBackupJson(await exportarBackupJson(db))).toMatchObject({
      valido: false,
      erro: expect.stringMatching(/duplicadas/),
    });
  } finally {
    await db.delete();
  }
});
