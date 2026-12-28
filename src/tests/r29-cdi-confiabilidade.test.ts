import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarBancoIsolado } from '@/data/database/schema';
import { inicializarBancoLocal } from '@/data/database/seed';
import {
  atualizarConfiguracao,
  obterConfiguracao,
  tentarAtualizarCdiPublico,
} from '@/data/repositories/configuracaoRepository';

function respostaJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('R29 — Série CDI (BCB SGS 12/4389) e confiabilidade (B04/B13/B21/B22)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('faz merge incremental com sobreposição de 7 dias e corrige ponto revisado sem perder histórico', async () => {
    const database = criarBancoIsolado(`r29-merge-${Date.now()}`);
    await inicializarBancoLocal(database);

    await atualizarConfiguracao(
      {
        taxaCdiAnualManual: 13.15,
        dataTaxaCdiManual: '2026-12-15',
        serieHistoricaCdi: [
          { data: '2026-12-02', taxaDiariaPercentual: 0.049 },
          { data: '2026-12-10', taxaDiariaPercentual: 0.049 },
          { data: '2026-12-15', taxaDiariaPercentual: 0.049, taxaAnualPercentual: 13.15 },
        ],
      },
      database
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('sgs.4389')) {
        return respostaJson([{ data: '24/12/2026', valor: '13.65' }]);
      }
      if (url.includes('sgs.12')) {
        return respostaJson([
          { data: '10/12/2026', valor: '0.050123' }, // correção sobreposta
          { data: '22/12/2026', valor: '0.050788' },
          { data: '24/12/2026', valor: '0.050788' },
        ]);
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const resultado = await tentarAtualizarCdiPublico(database, { maxTentativas: 1 });
    expect(resultado.taxa).toBe(13.65);
    expect(resultado.data).toBe('2026-12-24');
    expect(resultado.pontosSincronizados).toBe(3);

    // Verifica janela incremental com 7 dias de sobreposição (2026-12-15 - 7d = 08/12/2026)
    const chamadaDiaria = fetchSpy.mock.calls.find((c) => String(c[0]).includes('sgs.12'));
    expect(String(chamadaDiaria?.[0])).toContain('dataInicial=08/12/2026');

    const cfg = await obterConfiguracao(database);
    const serie = cfg?.serieHistoricaCdi ?? [];
    expect(serie.find((p) => p.data === '2026-12-02')?.taxaDiariaPercentual).toBe(0.049);
    expect(serie.find((p) => p.data === '2026-12-10')?.taxaDiariaPercentual).toBe(0.050123);
    expect(serie.find((p) => p.data === '2026-12-24')?.taxaAnualPercentual).toBe(13.65);

    await database.delete();
  });

  it('preserva histórico anterior em HTTP 429, timeout, modo offline e falha parcial', async () => {
    const database = criarBancoIsolado(`r29-falhas-${Date.now()}`);
    await inicializarBancoLocal(database);

    await atualizarConfiguracao(
      {
        taxaCdiAnualManual: 12.25,
        dataTaxaCdiManual: '2026-12-05',
        serieHistoricaCdi: [{ data: '2026-12-05', taxaDiariaPercentual: 0.045, taxaAnualPercentual: 12.25 }],
      },
      database
    );

    // 1) HTTP 429
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Too Many Requests', { status: 429 }));
    await expect(tentarAtualizarCdiPublico(database, { maxTentativas: 1 })).rejects.toThrow(/429/);

    // 2) Timeout
    vi.restoreAllMocks();
    const timeoutErr = new DOMException('Aborted', 'TimeoutError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(timeoutErr);
    await expect(tentarAtualizarCdiPublico(database, { maxTentativas: 1 })).rejects.toThrow();

    // 3) Offline / erro de rede
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(tentarAtualizarCdiPublico(database, { maxTentativas: 1 })).rejects.toThrow(/Failed to fetch/);

    // 4) Falha parcial (4389 OK, 12 retorna 503)
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('sgs.4389')) {
        return respostaJson([{ data: '24/12/2026', valor: '13.65' }]);
      }
      return new Response('Service Unavailable', { status: 503 });
    });
    await expect(tentarAtualizarCdiPublico(database, { maxTentativas: 1 })).rejects.toThrow(/503/);

    // Garante que o histórico anterior permanece intacto
    const cfg = await obterConfiguracao(database);
    expect(cfg?.taxaCdiAnualManual).toBe(12.25);
    expect(cfg?.dataTaxaCdiManual).toBe('2026-12-05');
    expect(cfg?.serieHistoricaCdi).toHaveLength(1);

    await database.delete();
  });

  it('rejeita série vazia, formato inválido, data civil inválida, taxa fora do limite e datas duplicadas', async () => {
    const database = criarBancoIsolado(`r29-validacao-${Date.now()}`);
    await inicializarBancoLocal(database);

    const casosInvalidos: Array<{ nome: string; anual: unknown; diario: unknown }> = [
      { nome: 'série diária vazia', anual: [{ data: '24/12/2026', valor: '13.65' }], diario: [] },
      { nome: 'formato não-array', anual: { erro: true }, diario: [] },
      {
        nome: 'data civil inválida (31/02)',
        anual: [{ data: '24/12/2026', valor: '13.65' }],
        diario: [{ data: '31/02/2026', valor: '0.05' }],
      },
      {
        nome: 'taxa diária acima do teto (>5%)',
        anual: [{ data: '24/12/2026', valor: '13.65' }],
        diario: [{ data: '24/12/2026', valor: '9.50' }],
      },
      {
        nome: 'taxa anual acima do teto (>100%)',
        anual: [{ data: '24/12/2026', valor: '150.00' }],
        diario: [{ data: '24/12/2026', valor: '0.05' }],
      },
      {
        nome: 'datas duplicadas na série diária',
        anual: [{ data: '24/12/2026', valor: '13.65' }],
        diario: [
          { data: '24/12/2026', valor: '0.05' },
          { data: '24/12/2026', valor: '0.051' },
        ],
      },
    ];

    for (const caso of casosInvalidos) {
      vi.restoreAllMocks();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        if (String(input).includes('sgs.4389')) return respostaJson(caso.anual);
        return respostaJson(caso.diario);
      });
      await expect(
        tentarAtualizarCdiPublico(database, { maxTentativas: 1 }),
        caso.nome
      ).rejects.toThrow();
    }

    await database.delete();
  });
});
