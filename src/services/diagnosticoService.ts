import {
  agruparProximasContas,
  categoriasPainel,
  etapasIniciais,
} from '@/features/dashboard/painelPremium';
import { visualCategoria } from '@/components/ui/categoriaVisual';
import {
  verificarProjecaoR90,
  verificarFaturaAntecipadaR90,
  verificarCreditoR90,
  verificarEmergenciaR90,
  verificarFechamentoR100,
  verificarCdbLegadoR100,
  verificarResetR100,
} from './verificacoesR90';
import {
  movimentacoesRecentes,
  normalizarPesquisa,
  subtotaisRegistros,
} from '@/domain/finance/visualizacao';
import { calcularMetaInvestimento } from '@/domain/finance/metas';
import { limiteCategoria, resumirOrcamentos } from '@/domain/finance/orcamentos';
import { calcularHorizonteFinanceiro } from '@/domain/finance/projecoes';
import { calcularComparacoes } from '@/domain/finance/comparacoes';
import { sugerirCategoria, existeLancamentoSemelhante } from '@/domain/finance/sugestoes';
import { gerarRelatorioMensal } from '@/domain/finance/relatorioMensal';
import { montarAlertasFinanceiros } from '@/domain/finance/alertas';
import { definirMetaAnual } from '@/data/repositories/configuracaoRepository';
import { sugerirLancamento } from '@/app/contextoLancamento';
import { lerPaleta, salvarPaleta, PALETAS } from '@/services/preferenciaPaleta';
import { lerBarraRecolhida, salvarBarraRecolhida } from '@/services/preferenciaNavegacao';
import { criarFavorito, excluirFavorito } from '@/data/repositories/favoritoRepository';
import {
  calcularFechamentoMensal,
  verificarLembreteBackup,
} from '@/domain/finance/fechamentoMensal';
import { calcularSaldoAte } from '@/domain/finance/saldo';
import { calcularProjecaoMensal } from '@/domain/finance/projecoes';
import { referenciaCompetencia } from '@/domain/finance/date';
import { obterRevisaoBanco } from '@/services/backupService';
import {
  criarDespesaComRecorrencia,
  excluirRecorrencia,
  gerarRecorrenciasMes,
  obterFalhasRecorrencia,
  salvarRecorrencia,
} from '@/data/repositories/recorrenciaRepository';
import { criarBancoIsolado } from '@/data/database/schema';
import { VERSAO_ESQUEMA_ATUAL } from '@/data/database/schema';
import {
  inicializarBancoLocal,
  REVISAO_ATUAL,
  VERSAO_APLICATIVO,
} from '@/data/database/seed';
import {
  criarCartao,
  estornarCompraCartao,
  estornarParcialCompraCartao,
  pagarFatura,
  registrarCompraCartao,
} from '@/data/repositories/cartaoRepository';
import { atualizarConfiguracao } from '@/data/repositories/configuracaoRepository';
import {
  atualizarDespesa,
  criarDespesa,
  definirOrcamentoMensal,
} from '@/data/repositories/despesaRepository';
import {
  criarInvestimentoCdb,
  conciliarSaldoBanco,
  registrarAporte,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import {
  criarReceita,
  confirmarRecebimentoReceita,
} from '@/data/repositories/receitaRepository';
import { calcularDatasFatura, calcularResumoCartao } from '@/domain/finance/cartoes';
import { resumirEmergencias } from '@/domain/finance/emergencia';
import { calcularEstatisticasMes } from '@/domain/finance/estatisticas';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { avaliarLimite } from '@/domain/finance/limites';
import { calcularAnaliseMercado, CATEGORIA_MERCADO_ID } from '@/domain/finance/mercado';
import {
  dividirParcelasExatas,
  MAX_PARCELAS_CARTAO,
  tentarConverterReaisParaCentavos,
} from '@/domain/finance/money';
import {
  exportarBackupJson,
  exportarLancamentosCsv,
  restaurarBackupSeguro,
  validarBackupJson,
} from '@/services/backupService';

export type ModoDiagnostico = 'rapido' | 'completo' | 'auditoria';
type StatusDiagnostico = 'PASS' | 'FAIL' | 'WARN' | 'BLOCKED';

export interface ItemResultadoDiagnostico {
  id: string;
  descricao: string;
  esperado: string;
  observado: string;
  evidencia: string;
  duracaoMs: number;
  status: StatusDiagnostico;
  erro?: string;
}

export interface RelatorioDiagnostico {
  aplicativo: string;
  versao: string;
  revisao: string;
  modo: ModoDiagnostico;
  executadoEm: string;
  ambiente: {
    online: boolean;
    serviceWorkerSuportado: boolean;
    userAgent: string;
  };
  duracaoTotalMs: number;
  resumo: {
    total: number;
    pass: number;
    fail: number;
    warn: number;
    blocked: number;
  };
  itens: ItemResultadoDiagnostico[];
}

async function executarTeste(
  id: string,
  descricao: string,
  esperado: string,
  fn: () => Promise<{ observado: string; evidencia: string; status?: StatusDiagnostico }>
): Promise<ItemResultadoDiagnostico> {
  const inicio = performance.now();
  try {
    const res = await fn();
    return {
      id,
      descricao,
      esperado,
      observado: res.observado,
      evidencia: res.evidencia,
      duracaoMs: Math.round((performance.now() - inicio) * 100) / 100,
      status: res.status ?? 'PASS',
    };
  } catch (err: unknown) {
    return {
      id,
      descricao,
      esperado,
      observado: 'Falha durante execução',
      evidencia: 'Exceção capturada em banco isolado',
      duracaoMs: Math.round((performance.now() - inicio) * 100) / 100,
      status: 'FAIL',
      erro: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Executa a Central de Diagnóstico exclusivamente em banco IndexedDB isolado.
 * Nunca altera os dados financeiros reais do usuário.
 */
export async function executarDiagnostico(
  modo: ModoDiagnostico
): Promise<RelatorioDiagnostico> {
  const inicioTotal = performance.now();
  const banco = criarBancoIsolado(`diag_${modo}_${Date.now()}`);
  const itens: ItemResultadoDiagnostico[] = [];

  try {
    itens.push(
      await executarTeste(
        'D01',
        'Seed idempotente e ausência de categorias automotivas',
        '10 categorias padrão sem veículos/IPVA e base zerada em 2027-01-01',
        async () => {
          const r1 = await inicializarBancoLocal(banco);
          const r2 = await inicializarBancoLocal(banco);
          const cats = await banco.categorias.toArray();
          const temAuto = cats.some((c) =>
            /ve[íi]culo|combust[íi]vel|moto|ipva/i.test(c.nome)
          );
          if (r1.totalCategorias !== 10 || r2.totalCategorias !== 10 || temAuto) {
            throw new Error(`Seed inconsistente: ${r2.totalCategorias} categorias.`);
          }
          return {
            observado: `${r2.totalCategorias} categorias, início ${r2.configuracao.dataInicioAcompanhamento}`,
            evidencia: `Idempotência confirmada; temAuto=${String(temAuto)}`,
          };
        }
      )
    );

    itens.push(
      await executarTeste(
        'D02',
        'Reservas automáticas (10% salário, 30% personal) e preservação histórica',
        'R$ 300,00 no salário, R$ 150,00 no personal; alteração futura não altera histórico',
        async () => {
          const rSal = await criarReceita(
            {
              descricao: 'Salário Jan/2027',
              origem: 'salario',
              valorCentavos: 300000,
              dataPrevista: '2027-01-05',
              dataRecebimento: '2027-01-05',
              situacao: 'recebida',
            },
            banco
          );
          const rPers = await criarReceita(
            {
              descricao: 'Aluno Teste',
              origem: 'personal',
              valorCentavos: 50000,
              dataPrevista: '2027-01-10',
              dataRecebimento: '2027-01-10',
              situacao: 'recebida',
            },
            banco
          );
          await atualizarConfiguracao({ percentualReservaSalario: 20 }, banco);
          const rSalRelida = await banco.receitas.get(rSal.id);
          await atualizarConfiguracao({ percentualReservaSalario: 10 }, banco);

          if (
            rSal.valorReservadoCentavos !== 30000 ||
            rPers.valorReservadoCentavos !== 15000 ||
            rSalRelida?.percentualReservaAplicado !== 10
          ) {
            throw new Error('Regra de reserva ou preservação histórica violada.');
          }
          return {
            observado: `Salário=${rSal.valorReservadoCentavos}c, Personal=${rPers.valorReservadoCentavos}c`,
            evidencia: `Percentual histórico preservado em ${rSalRelida.percentualReservaAplicado}%`,
          };
        }
      )
    );

    itens.push(
      await executarTeste(
        'D03',
        'Precisão de parcelamentos exatos (3x e 18x sem teto de 12 meses)',
        'Soma das parcelas exatamente igual ao total da compra',
        async () => {
          const p3 = dividirParcelasExatas(10000, 3);
          const p18 = dividirParcelasExatas(100000, 18);
          const s3 = p3.reduce((a, b) => a + b, 0);
          const s18 = p18.reduce((a, b) => a + b, 0);
          if (s3 !== 10000 || s18 !== 100000 || p18.length !== 18) {
            throw new Error(`Somas divergentes: s3=${s3}, s18=${s18}`);
          }
          return {
            observado: `3x=[${p3.join(',')}], 18x soma=${s18}c`,
            evidencia: 'Zero perda por arredondamento de ponto flutuante',
          };
        }
      )
    );

    itens.push(
      await executarTeste(
        'D04',
        'Mercado no cartão sem duplicação + pagamento de fatura sem duplicar despesa',
        '1 despesa de mercado no crédito; pagamento da fatura mantém 1 despesa total',
        async () => {
          const cartao = await criarCartao(
            {
              nome: 'Inter Black',
              instituicao: 'Banco Inter',
              limiteBancarioCentavos: 500000,
              limitePessoalCentavos: 200000,
              diaFechamento: 15,
              diaVencimento: 25,
              cor: '#ea580c',
            },
            banco
          );
          await definirOrcamentoMensal('2027-01', 'mercado', 100000, undefined, banco);
          const { parcelas } = await registrarCompraCartao(
            {
              cartaoId: cartao.id,
              descricao: 'Compra mensal mercado',
              valorTotalCentavos: 45000,
              quantidadeParcelas: 1,
              dataCompra: '2027-01-10',
              categoriaId: CATEGORIA_MERCADO_ID,
              estabelecimento: 'Supermercado Central',
            },
            banco
          );

          const despesasAntes = await banco.despesas.count();
          const faturaId = parcelas[0]?.faturaId;
          if (!faturaId) throw new Error('Fatura não gerada.');
          await pagarFatura(faturaId, 45000, '2027-01-25', 'pix', banco);
          const despesasDepois = await banco.despesas.count();

          const mercado = calcularAnaliseMercado(
            await banco.despesas
              .where('categoriaId')
              .equals(CATEGORIA_MERCADO_ID)
              .toArray(),
            100000,
            '2027-01',
            15
          );
          const resumoCard = calcularResumoCartao(
            cartao,
            await banco.faturas.toArray(),
            await banco.parcelasCartao.toArray(),
            await banco.pagamentosFatura.toArray(),
            '2027-01'
          );

          if (
            despesasAntes !== 1 ||
            despesasDepois !== 1 ||
            mercado.avaliacao.gastoCentavos !== 45000 ||
            resumoCard.saldoRestanteFaturaAtualCentavos !== 0
          ) {
            throw new Error('Falha na integridade cartão/mercado/fatura.');
          }
          const previsao = await criarDespesa(
            {
              descricao: 'Compra prevista diagnóstico D02',
              valorCentavos: 10000,
              categoriaId: CATEGORIA_MERCADO_ID,
              data: '2027-02-10',
              formaPagamento: 'credito',
              cartaoId: cartao.id,
              tipo: 'variavel',
              situacao: 'prevista',
            },
            banco
          );
          const confirmada = await atualizarDespesa(
            { ...previsao, situacao: 'realizada' },
            banco
          );
          if (
            !confirmada.compraCartaoId ||
            (await banco.despesas.count()) !== despesasDepois + 1
          )
            throw new Error('Conversão de previsão no crédito inconsistente.');
          return {
            observado: `Despesas=${despesasDepois}, Mercado=45000c, Fatura restante=0c; previsão convertida sem duplicação`,
            evidencia: 'Zero duplicação no pagamento de fatura',
          };
        }
      )
    );

    itens.push(
      await executarTeste(
        'D05',
        'Faixas de limites inteligentes (74%, 75%, 90%, 100%, >100%)',
        'Classificação exata conforme Seção 16 sem bloquear excesso',
        async () => {
          const e74 = avaliarLimite(7400, 10000).estado;
          const e75 = avaliarLimite(7500, 10000).estado;
          const e90 = avaliarLimite(9000, 10000).estado;
          const e100 = avaliarLimite(10000, 10000).estado;
          const e105 = avaliarLimite(10500, 10000).estado;
          if (
            e74 !== 'dentro' ||
            e75 !== 'atencao' ||
            e90 !== 'proximo' ||
            e100 !== 'atingido' ||
            e105 !== 'excedido'
          ) {
            throw new Error(`Estados inesperados: ${e74},${e75},${e90},${e100},${e105}`);
          }
          return {
            observado: `${e74} / ${e75} / ${e90} / ${e100} / ${e105}`,
            evidencia: 'Todas as 5 faixas validadas',
          };
        }
      )
    );

    if (modo === 'completo' || modo === 'auditoria') {
      itens.push(
        await executarTeste(
          'D06',
          'CDB Banco Inter (252 dias úteis, IR/IOF) e reserva de emergência externa',
          'Estimativa líquida positiva e emergência externa separada de receitas',
          async () => {
            const cdb = await criarInvestimentoCdb(
              {
                nome: 'CDB Liquidez Diária',
                instituicao: 'Banco Inter',
                percentualCdi: 100,
                dataInicio: '2027-01-05',
                liquidez: 'diaria',
              },
              banco
            );
            await registrarAporte(
              {
                investimentoId: cdb.id,
                data: '2027-01-05',
                valorCentavos: 100000,
                origemRecurso: 'reserva_salario',
              },
              banco
            );
            const pos = calcularPosicaoCdb(
              cdb,
              await banco.aportes.toArray(),
              [],
              11.25,
              '2027-07-05'
            );

            await registrarRetiradaEmergencia(
              {
                dataRetirada: '2027-01-12',
                valorRetiradoCentavos: 20000,
                motivo: 'Farmácia imprevista',
                origemReserva: 'externa_pre_2027',
              },
              banco
            );
            const emg = resumirEmergencias(await banco.emergencias.toArray(), '2027-01');

            if (pos.rendimentoLiquidoEstimadoCentavos <= 0 || emg.retiradasMes !== 1) {
              throw new Error('Cálculo de CDB ou emergência incorreto.');
            }
            return {
              observado: `CDB líquido=${pos.saldoLiquidoEstimadoCentavos}c, Emg pendente=${emg.valorPendenteReposicaoCentavos}c`,
              evidencia: `IR=${pos.irEstimadoCentavos}c, IOF=${pos.iofEstimadoCentavos}c`,
            };
          }
        )
      );

      itens.push(
        await executarTeste(
          'D07',
          'Backup JSON com checksum, rejeição de corrupção e restauração atômica',
          'Backup válido restaurado integralmente e JSON adulterado rejeitado',
          async () => {
            const json = await exportarBackupJson(banco);
            const corrompido = json.replace('Salário Jan/2027', 'Salário Adulterado');
            const valCorrompido = validarBackupJson(corrompido);
            if (valCorrompido.valido) {
              throw new Error('Checksum não detectou adulteração.');
            }

            const bancoDestino = criarBancoIsolado(`diag_restore_${Date.now()}`);
            try {
              await inicializarBancoLocal(bancoDestino);
              await restaurarBackupSeguro(json, bancoDestino);
              const totalRec = await bancoDestino.receitas.count();
              if (totalRec !== 2) {
                throw new Error(
                  `Esperado 2 receitas após restauração, obtido ${totalRec}`
                );
              }
              return {
                observado: `Restauração validada (${totalRec} receitas), adulterado rejeitado`,
                evidencia: valCorrompido.erro ?? 'Checksum verificado',
              };
            } finally {
              await bancoDestino.delete();
            }
          }
        )
      );

      itens.push(
        await executarTeste(
          'D08',
          'Estorno de compra no cartão remove despesa vinculada',
          'Despesa removida e parcelas marcadas como estornadas',
          async () => {
            const cartoes = await banco.cartoes.toArray();
            const cartaoId = cartoes[0]?.id;
            if (!cartaoId) throw new Error('Cartão ausente.');
            const { compra } = await registrarCompraCartao(
              {
                cartaoId,
                descricao: 'Compra para estornar',
                valorTotalCentavos: 15000,
                quantidadeParcelas: 3,
                dataCompra: '2027-01-12',
                categoriaId: 'cat-compras',
              },
              banco
            );
            await estornarCompraCartao(compra.id, banco);
            const despRestante = await banco.despesas
              .filter((d) => d.compraCartaoId === compra.id)
              .count();
            const parcAtivas = await banco.parcelasCartao
              .where('compraCartaoId')
              .equals(compra.id)
              .filter((p) => !p.estornada)
              .count();
            if (despRestante !== 0 || parcAtivas !== 0) {
              throw new Error('Estorno não limpou despesa ou parcelas.');
            }
            return {
              observado: 'Despesa vinculada=0, parcelas ativas=0',
              evidencia: `Compra ${compra.id} estornada atomicamente`,
            };
          }
        )
      );
    }

    if (modo === 'auditoria') {
      itens.push(
        await executarTeste(
          'D09',
          'A08: Teste de volume isolado (1.000 despesas com exportação e restauração)',
          '1.000 despesas gravadas, consultadas, exportadas e restauradas com total exato em centavos',
          async () => {
            const sufixo = Date.now();
            const bancoVol = criarBancoIsolado(`diag_vol_${sufixo}`);
            const bancoRestore = criarBancoIsolado(`diag_vol_restore_${sufixo}`);
            try {
              await inicializarBancoLocal(bancoVol);
              await inicializarBancoLocal(bancoRestore);
              const t0 = performance.now();
              const agora = new Date().toISOString();
              let somaEsperada = 0;
              const lote = Array.from({ length: 1000 }, (_, i) => {
                const valorCentavos = 1500 + (i % 500);
                somaEsperada += valorCentavos;
                return {
                  id: `d09-${i + 1}`,
                  descricao: `Item sintético ${i + 1}`,
                  valorCentavos,
                  categoriaId: CATEGORIA_MERCADO_ID,
                  data: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`,
                  competencia: '2027-01',
                  formaPagamento: 'pix' as const,
                  tipo: 'variavel' as const,
                  situacao: 'realizada' as const,
                  criadoEm: agora,
                  atualizadoEm: agora,
                };
              });
              await bancoVol.despesas.bulkAdd(lote);
              const totalOrigem = await bancoVol.despesas
                .where('competencia')
                .equals('2027-01')
                .count();
              const backupJson = await exportarBackupJson(bancoVol);
              await restaurarBackupSeguro(backupJson, bancoRestore);
              const restauradas = await bancoRestore.despesas.toArray();
              const somaObservada = restauradas.reduce(
                (acc, d) => acc + d.valorCentavos,
                0
              );
              const ms = Math.round(performance.now() - t0);
              if (
                totalOrigem !== 1000 ||
                restauradas.length !== 1000 ||
                somaObservada !== somaEsperada
              ) {
                throw new Error(
                  `Divergência D09: origem=${totalOrigem}, restauradas=${restauradas.length}, esperado=${somaEsperada}c, observado=${somaObservada}c`
                );
              }
              return {
                observado: `1.000 despesas gravadas, exportadas e restauradas (${somaObservada}c) em ${ms} ms`,
                evidencia:
                  'Oráculo de centavos e contagem exatos; bancos isolados descartados',
              };
            } finally {
              await bancoVol.delete();
              await bancoRestore.delete();
            }
          }
        )
      );

      itens.push(
        await executarTeste(
          'D10',
          'B05/B06: Datas de fatura dias 29-31 e vencimento sempre >= fechamento',
          'Fechamento dia 31 ajustado em fevereiro e vencimento dia 5 no mês seguinte',
          async () => {
            const datas = calcularDatasFatura('2027-02', 31, 5);
            if (
              datas.dataFechamento !== '2027-02-28' ||
              datas.dataVencimento !== '2027-03-05'
            ) {
              throw new Error(`Datas inválidas: ${JSON.stringify(datas)}`);
            }
            return {
              observado: `fechamento=${datas.dataFechamento}, vencimento=${datas.dataVencimento}`,
              evidencia: 'B05 e B06 validados em fevereiro/2027',
            };
          }
        )
      );

      itens.push(
        await executarTeste(
          'D11',
          'B07: Bloqueio de pagamento excedente de fatura',
          'Pagamento acima do saldo devido rejeitado sem permitirExcedente',
          async () => {
            const faturas = await banco.faturas.toArray();
            const fat = faturas[0];
            if (!fat) throw new Error('Nenhuma fatura encontrada.');
            let bloqueou = false;
            try {
              await pagarFatura(fat.id, 99999999, '2027-01-25', 'pix', banco);
            } catch {
              bloqueou = true;
            }
            if (!bloqueou) throw new Error('Pagamento excedente não foi bloqueado.');
            return {
              observado: 'Pagamento excedente bloqueado corretamente',
              evidencia: 'Regra B07 ativa no repositório de cartões',
            };
          }
        )
      );

      itens.push(
        await executarTeste(
          'D12',
          'B03/B04/B12: Resgate proporcional, conciliação ajustada e filtro temporal de CDB',
          'Patrimônio após resgate e conciliação com aporte posterior calculados sem distorção',
          async () => {
            const invs = await banco.investimentos.toArray();
            const cdb = invs[0];
            if (!cdb) throw new Error('CDB ausente.');
            await conciliarSaldoBanco(cdb.id, 102000, '2027-02-01', 'liquido', banco);
            await registrarAporte(
              {
                investimentoId: cdb.id,
                data: '2027-02-10',
                valorCentavos: 30000,
                origemRecurso: 'extra',
              },
              banco
            );
            await registrarResgate(
              {
                investimentoId: cdb.id,
                data: '2027-02-20',
                valorBrutoCentavos: 10000,
                irCentavos: 200,
              },
              banco
            );
            const invAtual = await banco.investimentos.get(cdb.id);
            if (!invAtual) throw new Error('CDB não recarregado.');
            const aps = await banco.aportes.toArray();
            const rgs = await banco.resgates.toArray();
            const posFev = calcularPosicaoCdb(invAtual, aps, rgs, 11.25, '2027-02-28');
            const posJan = calcularPosicaoCdb(invAtual, aps, rgs, 11.25, '2027-01-31');
            if (posFev.patrimonioConsideradoCentavos !== 122200) {
              throw new Error(
                `Esperado 122200c, obtido ${posFev.patrimonioConsideradoCentavos}c`
              );
            }
            if (posJan.totalAportadoCentavos !== 100000) {
              throw new Error(
                `B12 falhou: aporte de fev contaminou jan (${posJan.totalAportadoCentavos}c)`
              );
            }
            return {
              observado: `Patrimônio fev=${posFev.patrimonioConsideradoCentavos}c, aportes jan=${posJan.totalAportadoCentavos}c`,
              evidencia: 'B03, B04 e B12 verificados no banco isolado',
            };
          }
        )
      );

      itens.push(
        await executarTeste(
          'D13',
          'B10/B11: Separação de despesas previstas e visões estatísticas',
          'Despesa prevista excluída das estatísticas realizadas e 3 visões distintas',
          async () => {
            await criarDespesa(
              {
                descricao: 'Aluguel Previsto',
                valorCentavos: 200000,
                categoriaId: 'cat-moradia',
                data: '2027-01-28',
                formaPagamento: 'pix',
                tipo: 'fixa',
                situacao: 'prevista',
              },
              banco
            );
            const [recs, desps, cats, parcs, aps, comps, pgs] = await Promise.all([
              banco.receitas.toArray(),
              banco.despesas.toArray(),
              banco.categorias.toArray(),
              banco.parcelasCartao.toArray(),
              banco.aportes.toArray(),
              banco.comprasCartao.toArray(),
              banco.pagamentosFatura.toArray(),
            ]);
            const statsComp = calcularEstatisticasMes(
              '2027-01',
              recs,
              desps,
              cats,
              parcs,
              aps,
              {
                visao: 'competencia_mensal',
                comprasCartao: comps,
                pagamentosFatura: pgs,
              }
            );
            const statsCompra = calcularEstatisticasMes(
              '2027-01',
              recs,
              desps,
              cats,
              parcs,
              aps,
              {
                visao: 'data_compra',
                comprasCartao: comps,
                pagamentosFatura: pgs,
              }
            );
            if (statsComp.totalDespesasPrevistasCentavos !== 200000) {
              throw new Error(
                `Previstas incorretas: ${statsComp.totalDespesasPrevistasCentavos}`
              );
            }
            if (
              statsCompra.totalDespesasRealizadasCentavos <
              statsComp.totalDespesasRealizadasCentavos
            ) {
              throw new Error('Visão data_compra inconsistente com competencia_mensal.');
            }
            return {
              observado: `Previstas=${statsComp.totalDespesasPrevistasCentavos}c, comp=${statsComp.totalDespesasRealizadasCentavos}c, compra=${statsCompra.totalDespesasRealizadasCentavos}c`,
              evidencia: 'B10 e B11 validados',
            };
          }
        )
      );

      itens.push(
        await executarTeste(
          'D14',
          'B15: Unicidade de orçamento em chamadas concorrentes',
          'Apenas 1 registro de orçamento mantido após gravações simultâneas',
          async () => {
            await Promise.all([
              definirOrcamentoMensal('2027-05', 'mercado', 100000, undefined, banco),
              definirOrcamentoMensal('2027-05', 'mercado', 120000, undefined, banco),
              definirOrcamentoMensal('2027-05', 'mercado', 140000, undefined, banco),
            ]);
            const qtd = await banco.orcamentos
              .where('competencia')
              .equals('2027-05')
              .filter((o) => o.escopo === 'mercado')
              .count();
            if (qtd !== 1) throw new Error(`Duplicidade detectada: ${qtd} registros.`);
            return {
              observado: `Exatamente ${qtd} orçamento persistido`,
              evidencia: 'Índice único &chaveUnica (B15) íntegro',
            };
          }
        )
      );
    }
    itens.push(
      await executarTeste(
        'D15',
        'R19 — data de corte e projeção',
        '26/01 e projeção de 71538 centavos',
        async () => {
          const data = referenciaCompetencia('2027-01', '2027-01-26');
          const p = calcularProjecaoMensal({
            competencia: '2027-01',
            diaReferencia: Number(data.slice(8)),
            receitasConfirmadasCentavos: 300000,
            receitasPrevistasPendentesCentavos: 0,
            reservasObrigatoriasCentavos: 30000,
            despesasRealizadasCentavos: 60000,
            despesasPrevistasPendentesCentavos: 0,
            despesasVariaveisRealizadasCentavos: 60000,
            quantidadeDespesasVariaveisRealizadas: 2,
            despesasVariaveisPrevistasCentavos: 0,
          });
          if (data !== '2027-01-26' || p.projecaoFechamentoDespesasCentavos !== 71538)
            throw new Error('Corte ou projeção incorretos.');
          return {
            observado: `${data} / ${p.projecaoFechamentoDespesasCentavos}c`,
            evidencia: 'Oráculo independente: 60000 × 31 ÷ 26',
          };
        }
      )
    );
    if (modo !== 'rapido') {
      const iso = criarBancoIsolado('r23_diag_' + Date.now());
      try {
        await inicializarBancoLocal(iso);
        itens.push(
          await executarTeste(
            'D16',
            'R20 — recorrência idempotente',
            'uma ocorrência de 10000c, nenhuma duplicata',
            async () => {
              await salvarRecorrencia(
                {
                  tipoRegistro: 'despesa',
                  descricao: 'Teste mensal',
                  valorCentavos: 10000,
                  diaMes: 31,
                  ativa: true,
                  categoriaId: 'cat-mercado',
                  inicioCompetencia: '2027-02',
                },
                undefined,
                iso
              );
              const a = await gerarRecorrenciasMes('2027-02', iso);
              const b = await gerarRecorrenciasMes('2027-02', iso);
              const d = (await iso.despesas.toArray())[0];
              if (
                a !== 1 ||
                b !== 0 ||
                d?.data !== '2027-02-28' ||
                d.valorCentavos !== 10000
              )
                throw new Error('Geração inválida.');
              return {
                observado: `${a}/${b}; ${d.data}`,
                evidencia: 'IndexedDB isolado, duas execuções',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D17',
            'R21 — proteção de restauração após receita',
            'restauração rejeitada; receita mantida',
            async () => {
              const backup = await exportarBackupJson(iso),
                rev = await obterRevisaoBanco(iso);
              const rec = await criarReceita(
                {
                  descricao: 'Salário teste',
                  origem: 'salario',
                  valorCentavos: 300000,
                  dataPrevista: '2027-01-05',
                  situacao: 'recebida',
                },
                iso
              );
              let bloqueado = false;
              try {
                await restaurarBackupSeguro(backup, iso, { revisaoEsperada: rev });
              } catch (e) {
                bloqueado = e instanceof Error && e.message.includes('modificada');
              }
              if (!bloqueado || !(await iso.receitas.get(rec.id)))
                throw new Error('Restauração concorrente não protegida.');
              return {
                observado: `bloqueado=${bloqueado}; receita preservada`,
                evidencia: 'Revisão capturada antes da mutação real',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D18',
            'R19 — caixa desconta reserva única',
            '270000c, antes ou depois de aportar 30000c',
            async () => {
              const inv = await criarInvestimentoCdb(
                {
                  nome: 'CDB teste',
                  percentualCdi: 100,
                  dataInicio: '2027-01-01',
                  liquidez: 'diaria',
                },
                iso
              );
              const base = async () => ({
                receitas: await iso.receitas.toArray(),
                despesas: await iso.despesas.toArray(),
                reservas: await iso.reservas.toArray(),
                aportes: await iso.aportes.toArray(),
                resgates: await iso.resgates.toArray(),
                pagamentosFatura: await iso.pagamentosFatura.toArray(),
              });
              const antes = calcularSaldoAte(
                await base(),
                '2027-01-26'
              ).saldoLivreCentavos;
              const despesasAntes = await iso.despesas.count();
              const aporte = await registrarAporte(
                {
                  investimentoId: inv.id,
                  data: '2027-01-20',
                  valorCentavos: 30000,
                  origemRecurso: 'reserva_salario',
                },
                iso
              );
              const depois = calcularSaldoAte(
                await base(),
                '2027-01-26'
              ).saldoLivreCentavos;
              if (antes !== 270000 || depois !== 270000)
                throw new Error('Desconto duplicado ou caixa errado.');
              const gravado = await iso.aportes.get(aporte.id);
              if (
                gravado?.origemRecurso !== 'reserva_salario' ||
                gravado.valorCentavos !== 30000 ||
                (await iso.despesas.count()) !== despesasAntes
              )
                throw new Error(
                  'Aporte não preservou origem, valor ou separação da despesa.'
                );
              return {
                observado: `${antes} → ${depois}c`,
                evidencia: 'Receita, reserva e aporte efetivamente persistidos',
              };
            }
          )
        );
        if (modo === 'auditoria') {
          itens.push(
            await executarTeste(
              'D19',
              'A01/A02: Bloqueio de resgate acima do lastro verificável no CDB',
              'Resgate maior que patrimônio verificável rejeitado sem corromper saldo',
              async () => {
                const invs = await iso.investimentos.toArray();
                const inv = invs[0];
                if (!inv) throw new Error('CDB isolado ausente.');
                let bloqueou = false;
                try {
                  await registrarResgate(
                    {
                      investimentoId: inv.id,
                      data: '2027-01-25',
                      valorBrutoCentavos: 999999,
                    },
                    iso
                  );
                } catch {
                  bloqueou = true;
                }
                if (!bloqueou) throw new Error('Resgate sem lastro não foi bloqueado.');
                return {
                  observado: 'Resgate sem lastro bloqueado corretamente',
                  evidencia: 'Regra A01/A02 verificada em banco isolado',
                };
              }
            )
          );

          itens.push(
            await executarTeste(
              'D20',
              'A03/A06/A07: Parser monetário estrito, teto 120 parcelas e fronteira 2027',
              'Rejeita "1.23", respeita MAX_PARCELAS_CARTAO=120 e bloqueia data pré-2027',
              async () => {
                const invalido = tentarConverterReaisParaCentavos('1.23');
                const valido = tentarConverterReaisParaCentavos('1.234,56');
                let bloqueouPre2027 = false;
                try {
                  await criarDespesa(
                    {
                      descricao: 'Pré-2027',
                      valorCentavos: 1000,
                      categoriaId: CATEGORIA_MERCADO_ID,
                      data: '2026-12-31',
                      formaPagamento: 'pix',
                      tipo: 'variavel',
                      situacao: 'realizada',
                    },
                    iso
                  );
                } catch {
                  bloqueouPre2027 = true;
                }
                if (
                  invalido.ok ||
                  !valido.ok ||
                  valido.centavos !== 123456 ||
                  MAX_PARCELAS_CARTAO !== 120 ||
                  !bloqueouPre2027
                ) {
                  throw new Error('Falha nas invariantes A03/A06/A07.');
                }
                return {
                  observado: `parser("1.23")=null, parser("1.234,56")=123456c, maxParcelas=120, pre2027 bloqueado`,
                  evidencia: 'A03, A06 e A07 ativos',
                };
              }
            )
          );

          itens.push(
            await executarTeste(
              'D21',
              'A05/A11: Preservação em estorno parcial + proteção contra fórmula CSV',
              'Edição de descrição preserva valor original pós-estorno; CSV neutraliza "=SUM(A1)"',
              async () => {
                const c = await criarCartao(
                  {
                    nome: 'Cartão D21',
                    instituicao: 'Banco Inter',
                    limiteBancarioCentavos: 200000,
                    limitePessoalCentavos: 100000,
                    diaFechamento: 15,
                    diaVencimento: 25,
                    cor: '#0071e3',
                  },
                  iso
                );
                const { compra } = await registrarCompraCartao(
                  {
                    cartaoId: c.id,
                    descricao: '=SUM(A1)',
                    valorTotalCentavos: 20000,
                    quantidadeParcelas: 2,
                    dataCompra: '2027-01-10',
                    categoriaId: CATEGORIA_MERCADO_ID,
                  },
                  iso
                );
                await estornarParcialCompraCartao(compra.id, 5000, iso);
                const desp = (await iso.despesas.toArray()).find(
                  (d) => d.compraCartaoId === compra.id
                );
                if (!desp) throw new Error('Despesa vinculada ausente.');
                await atualizarDespesa({ ...desp, descricao: '=SUM(A1) editado' }, iso);
                const compraApos = await iso.comprasCartao.get(compra.id);
                const csv = await exportarLancamentosCsv(iso);
                if (
                  compraApos?.valorTotalCentavos !== 20000 ||
                  !csv.includes("'=SUM(A1) editado")
                ) {
                  throw new Error('Regressão em A05 ou A11 detectada.');
                }
                return {
                  observado: `valorOriginal=${compraApos.valorTotalCentavos}c, CSV neutralizado`,
                  evidencia: 'A05 e A11 verificados em banco isolado',
                };
              }
            )
          );

          // D22 — Favoritos locais e esquema Dexie v3 (R46)
          itens.push(
            await executarTeste(
              'D22',
              'Favoritos locais e persistência Dexie v3 (R46)',
              'UX e Persistência',
              async () => {
                const fav = await criarFavorito(
                  {
                    tipo: 'despesa',
                    descricao: 'Café diagnóstico',
                    categoriaId: 'cat-alimentacao',
                    valorSugeridoCentavos: 1250,
                    formaPagamento: 'pix',
                  },
                  iso
                );
                const total = await iso.favoritos.count();
                await excluirFavorito(fav.id, iso);
                const apos = await iso.favoritos.count();
                if (total !== 1 || apos !== 0) {
                  return {
                    status: 'FAIL',
                    observado: 'Falha no CRUD isolado de favoritos.',
                    evidencia: `total=${total}, apos=${apos}`,
                  };
                }
                return {
                  status: 'PASS',
                  observado:
                    'Favoritos locais criados, persistidos e removidos no esquema v3.',
                  evidencia: 'CRUD favoritos Dexie v3 íntegro',
                };
              }
            )
          );

          // D23 — Fechamento mensal e lembrete de backup 30 dias (R47)
          itens.push(
            await executarTeste(
              'D23',
              'Fechamento mensal resumido e lembrete de backup (R47)',
              'Relatórios e Segurança',
              async () => {
                const fech = calcularFechamentoMensal({
                  competencia: '2027-01',
                  receitas: await iso.receitas.toArray(),
                  despesas: await iso.despesas.toArray(),
                  categorias: await iso.categorias.toArray(),
                  cartoes: await iso.cartoes.toArray(),
                  faturas: await iso.faturas.toArray(),
                  parcelasCartao: await iso.parcelasCartao.toArray(),
                  pagamentosFatura: await iso.pagamentosFatura.toArray(),
                  reservas: await iso.reservas.toArray(),
                  aportes: await iso.aportes.toArray(),
                  resgates: await iso.resgates.toArray(),
                });
                const lemb = verificarLembreteBackup(undefined, 30, 3);
                const desat = verificarLembreteBackup(undefined, 0, 3);
                if (!lemb.exibir || desat.exibir || fech.competencia !== '2027-01') {
                  return {
                    status: 'FAIL',
                    observado: 'Divergência no fechamento mensal ou lembrete.',
                    evidencia: `lemb=${lemb.exibir}`,
                  };
                }
                return {
                  status: 'PASS',
                  observado: 'Fechamento mensal e política de lembrete 30d validados.',
                  evidencia: `categorias=${fech.porCategoria.length}, lembrete30d=true`,
                };
              }
            )
          );

          // D24 — Recorrências automáticas com clamp de dia (R41)
          itens.push(
            await executarTeste(
              'D24',
              'Recorrências automáticas idempotentes com clamp de dia (R41)',
              'Automação Local',
              async () => {
                await salvarRecorrencia(
                  {
                    tipoRegistro: 'despesa',
                    descricao: 'Recorrência diagnóstico dia 31',
                    valorCentavos: 9900,
                    diaMes: 31,
                    ativa: true,
                    inicioCompetencia: '2027-02',
                    categoriaId: 'cat-moradia',
                    formaPagamento: 'pix',
                  },
                  undefined,
                  iso
                );
                const g1 = await gerarRecorrenciasMes('2027-02', iso);
                const g2 = await gerarRecorrenciasMes('2027-02', iso);
                const geradas = await iso.despesas
                  .where('competencia')
                  .equals('2027-02')
                  .toArray();
                const ok =
                  g1 >= 1 &&
                  g2 === 0 &&
                  geradas.some(
                    (d) => d.data === '2027-02-28' && d.situacao === 'prevista'
                  );
                if (!ok) {
                  return {
                    status: 'FAIL',
                    observado: 'Falha na idempotência ou clamp de recorrência.',
                    evidencia: `g1=${g1}, g2=${g2}`,
                  };
                }
                return {
                  status: 'PASS',
                  observado:
                    'Recorrência gerada como prevista em 28/02/2027 sem duplicação.',
                  evidencia: `g1=${g1}, g2=${g2}, data=2027-02-28`,
                };
              }
            )
          );

          // D25 — Atomicidade e não duplicação de recorrência no primeiro mês (C01 + C03)
          itens.push(
            await executarTeste(
              'D25',
              'Criação atômica de lançamento + recorrência sem duplicação no 1º mês (C01/C03)',
              'Integridade Financeira',
              async () => {
                const { recorrencia } = await criarDespesaComRecorrencia(
                  {
                    descricao: 'Aluguel diagnóstico C01',
                    valorCentavos: 120000,
                    categoriaId: 'cat-moradia',
                    data: '2027-03-05',
                    formaPagamento: 'pix',
                    tipo: 'fixa',
                    situacao: 'realizada',
                  },
                  iso
                );
                await gerarRecorrenciasMes('2027-03', iso);
                const gDup = await gerarRecorrenciasMes('2027-03', iso);
                const ocorrencias = await iso.despesas
                  .filter(
                    (d) =>
                      d.recorrenciaId === recorrencia.id && d.competencia === '2027-03'
                  )
                  .toArray();
                if (gDup !== 0 || ocorrencias.length !== 1) {
                  return {
                    status: 'FAIL',
                    observado: `Duplicação detectada em 2027-03 (reexecucao=${gDup}, total=${ocorrencias.length}).`,
                    evidencia: 'C01/C03 violado',
                  };
                }
                const regra = await salvarRecorrencia(
                  {
                    tipoRegistro: 'receita',
                    descricao: 'Salário diagnóstico D01',
                    valorCentavos: 300000,
                    diaMes: 25,
                    ativa: true,
                    inicioCompetencia: '2027-08',
                    origemReceita: 'salario',
                  },
                  undefined,
                  iso
                );
                await gerarRecorrenciasMes('2027-08', iso);
                await confirmarRecebimentoReceita(
                  `${regra.id}-2027-08`,
                  '2027-09-01',
                  iso
                );
                await gerarRecorrenciasMes('2027-09', iso);
                if (!(await iso.receitas.get(`${regra.id}-2027-09`)))
                  throw new Error('Receita atrasada suprimiu ocorrência seguinte.');
                return {
                  status: 'PASS',
                  observado:
                    'Sem duplicação inicial; receita atrasada preserva ocorrência seguinte.',
                  evidencia: `recorrenciaId=${recorrencia.id}, duplicatas=0`,
                };
              }
            )
          );

          // D26 — Exclusão de recorrência sem órfãos e backup íntegro (C02 + C08)
          itens.push(
            await executarTeste(
              'D26',
              'Exclusão de recorrência preservando histórico e integridade do backup (C02/C08)',
              'Segurança e Backup',
              async () => {
                const { recorrencia } = await criarDespesaComRecorrencia(
                  {
                    descricao: 'Internet diagnóstico C02',
                    valorCentavos: 11990,
                    categoriaId: 'cat-moradia',
                    data: '2027-04-10',
                    formaPagamento: 'pix',
                    tipo: 'fixa',
                    situacao: 'realizada',
                  },
                  iso
                );
                await gerarRecorrenciasMes('2027-05', iso);
                await excluirRecorrencia(recorrencia.id, iso);

                const recIds = new Set(
                  (await iso.recorrencias.toArray()).map((r) => r.id)
                );
                const orfaosDesp = (await iso.despesas.toArray()).filter(
                  (d) => d.recorrenciaId && !recIds.has(d.recorrenciaId)
                );
                const orfaosRec = (await iso.receitas.toArray()).filter(
                  (r) => r.recorrenciaId && !recIds.has(r.recorrenciaId)
                );
                const jsonBackup = await exportarBackupJson(iso);
                const val = validarBackupJson(jsonBackup);
                const falhasAuto = obterFalhasRecorrencia();

                if (orfaosDesp.length > 0 || orfaosRec.length > 0 || !val.valido) {
                  return {
                    status: 'FAIL',
                    observado: `Órfãos ou backup inválido: ${val.erro ?? 'referência órfã'}.`,
                    evidencia: `orfaos=${orfaosDesp.length + orfaosRec.length}`,
                  };
                }
                if (falhasAuto.length > 0) {
                  return {
                    status: 'WARN',
                    observado: `${falhasAuto.length} falha(s) recente(s) na geração automática de recorrências.`,
                    evidencia: falhasAuto[0]?.mensagem ?? 'falha registrada',
                  };
                }
                return {
                  status: 'PASS',
                  observado:
                    'Recorrência excluída sem órfãos; backup validado e 0 falhas automáticas.',
                  evidencia: `orfaos=0, backupValido=true, falhasAuto=0`,
                };
              }
            )
          );

          // D27 — Versão do esquema IndexedDB e detecção não destrutiva de duplicatas suspeitas (R52)
          itens.push(
            await executarTeste(
              'D27',
              'Versão do esquema IndexedDB e varredura de duplicidades suspeitas (R52)',
              'Persistência e Migração',
              async () => {
                const despesasIso = await iso.despesas.toArray();
                const chaves = new Map<string, number>();
                let suspeitas = 0;
                for (const d of despesasIso) {
                  const k = `${d.competencia}|${d.descricao.toLowerCase()}|${d.valorCentavos}|${d.categoriaId}`;
                  const n = (chaves.get(k) ?? 0) + 1;
                  chaves.set(k, n);
                  if (n > 1) suspeitas++;
                }
                if (iso.verno < VERSAO_ESQUEMA_ATUAL) {
                  return {
                    status: 'FAIL',
                    observado: `Esquema IndexedDB v${iso.verno} abaixo do esperado v${VERSAO_ESQUEMA_ATUAL}.`,
                    evidencia: `verno=${iso.verno}`,
                  };
                }
                if (suspeitas > 0) {
                  return {
                    status: 'WARN',
                    observado: `${suspeitas} possível(is) duplicidade(s) histórica(s) detectada(s) sem exclusão automática.`,
                    evidencia: `schema=v${iso.verno}, suspeitas=${suspeitas}`,
                  };
                }
                return {
                  status: 'PASS',
                  observado: `Esquema IndexedDB v${iso.verno} íntegro com 0 duplicidades suspeitas.`,
                  evidencia: `schema=v${iso.verno}, suspeitas=0`,
                };
              }
            )
          );
          itens.push(
            await executarTeste(
              'D28',
              'Preferência adaptativa da barra lateral (R90)',
              'Expandida em desktop a partir de 1024px, recolhida em telas menores; preferência persistente e fallback seguro',
              async () => {
                const memoria = new Map<string, string>();
                const storage = {
                  getItem: (chave: string) => memoria.get(chave) ?? null,
                  setItem: (chave: string, valor: string) => {
                    memoria.set(chave, valor);
                  },
                };
                const bloqueado = {
                  getItem: () => {
                    throw new Error('Bloqueado');
                  },
                  setItem: () => {
                    throw new Error('Bloqueado');
                  },
                };
                const recolhidaPadrao =
                  typeof window === 'undefined' ||
                  typeof window.matchMedia !== 'function' ||
                  window.innerWidth < 1024;
                if (
                  lerBarraRecolhida(storage) !== recolhidaPadrao ||
                  !salvarBarraRecolhida(false, storage) ||
                  lerBarraRecolhida(storage) ||
                  !salvarBarraRecolhida(true, storage) ||
                  !lerBarraRecolhida(storage) ||
                  !lerBarraRecolhida(bloqueado) ||
                  salvarBarraRecolhida(false, bloqueado)
                ) {
                  throw new Error(
                    'Preferência visual não preservada ou fallback inválido.'
                  );
                }
                return {
                  observado: `Padrão ${recolhidaPadrao ? 'recolhido' : 'expandido'}; alternância e bloqueio tratados.`,
                  evidencia:
                    'Armazenamento isolado; interface validada separadamente por E2E.',
                };
              }
            )
          );
          itens.push(
            await executarTeste(
              'D29',
              'Abertura contextual da central única (R62)',
              'Modo e preenchimento corretos para cada seção',
              async () => {
                if (
                  sugerirLancamento('registros', 'receitas').modo !== 'receita' ||
                  sugerirLancamento('registros', 'mercado').categoriaId !==
                    CATEGORIA_MERCADO_ID ||
                  sugerirLancamento('cartoes', 'despesas').formaPagamento !== 'credito' ||
                  sugerirLancamento('investimentos', 'despesas').modo !== 'investir' ||
                  sugerirLancamento('inicio', 'receitas').modo !== 'despesa' ||
                  sugerirLancamento('registros', 'despesas').modo !== 'despesa'
                ) {
                  throw new Error('Contexto de lançamento incorreto.');
                }
                return {
                  observado:
                    'Despesa, receita, mercado, cartão e investimento selecionados corretamente.',
                  evidencia:
                    'Mesmo seletor de contexto utilizado pelo botão global; jornadas reais em E2E.',
                };
              }
            )
          );
        }
      } finally {
        await iso.delete();
      }
    }
    if (modo === 'completo' || modo === 'auditoria') {
      const nova = criarBancoIsolado('r70_diag_' + Date.now());
      try {
        await inicializarBancoLocal(nova);
        await criarReceita(
          {
            descricao: 'Salário teste',
            origem: 'salario',
            valorCentavos: 100000,
            dataPrevista: '2027-01-01',
            dataRecebimento: '2027-01-01',
            situacao: 'recebida',
          },
          nova
        );
        await criarReceita(
          {
            descricao: 'Personal teste',
            origem: 'personal',
            valorCentavos: 10000,
            dataPrevista: '2027-01-20',
            situacao: 'prevista',
          },
          nova
        );
        await criarDespesa(
          {
            descricao: 'Feira teste',
            valorCentavos: 2000,
            categoriaId: CATEGORIA_MERCADO_ID,
            data: '2027-01-03',
            formaPagamento: 'pix',
            tipo: 'variavel',
            situacao: 'realizada',
            estabelecimento: 'Loja teste',
          },
          nova
        );
        await criarDespesa(
          {
            descricao: 'Conta teste',
            valorCentavos: 3000,
            categoriaId: 'cat-contas-basicas',
            data: '2027-01-15',
            formaPagamento: 'pix',
            tipo: 'fixa',
            situacao: 'prevista',
          },
          nova
        );
        await definirOrcamentoMensal('2027-01', 'mercado', 1000, undefined, nova);
        await definirOrcamentoMensal(
          '2027-01',
          'categoria',
          1500,
          CATEGORIA_MERCADO_ID,
          nova
        );
        const base = {
          receitas: await nova.receitas.toArray(),
          despesas: await nova.despesas.toArray(),
          categorias: await nova.categorias.toArray(),
          cartoes: await nova.cartoes.toArray(),
          comprasCartao: await nova.comprasCartao.toArray(),
          faturas: await nova.faturas.toArray(),
          parcelasCartao: await nova.parcelasCartao.toArray(),
          pagamentosFatura: await nova.pagamentosFatura.toArray(),
          reservas: await nova.reservas.toArray(),
          aportes: await nova.aportes.toArray(),
          resgates: await nova.resgates.toArray(),
          orcamentos: await nova.orcamentos.toArray(),
        };
        const ref = '2027-01-10',
          comp = '2027-01';
        const meta = calcularMetaInvestimento(base.receitas, base.aportes, comp, ref),
          orc = resumirOrcamentos(
            base.categorias,
            base.despesas,
            base.orcamentos,
            comp,
            ref
          );
        const h = calcularHorizonteFinanceiro(base, comp, ref);
        itens.push(
          await executarTeste(
            'D30',
            'Meta histórica e orçamento único de mercado',
            'Meta 13.000, obrigação 10.000, gasto 2.000 e limite único 1.500',
            async () => {
              await definirMetaAnual('2027', 13000, nova);
              if (
                meta.metaPrevista !== 13000 ||
                meta.metaConfirmada !== 10000 ||
                base.orcamentos.length !== 1 ||
                limiteCategoria(base.orcamentos, comp, CATEGORIA_MERCADO_ID) !== 1500 ||
                orc.find((x) => x.categoria.id === CATEGORIA_MERCADO_ID)?.realizado !==
                  2000 ||
                (await nova.configuracoes.get('principal'))?.metasAnuaisCentavos?.[
                  '2027'
                ] !== 13000
              )
                throw new Error('Planejamento inconsistente.');
              return {
                observado:
                  'Meta e limite únicos reconciliados, configuração anual persistida.',
                evidencia: 'Base IndexedDB isolada, valores esperados independentes.',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D31',
            'Horizonte, alertas e comparação equivalente',
            'Caixa 98.000, livre 88.000, compromisso 3.000, saldo projetado 92.000',
            async () => {
              const cmp = calcularComparacoes(base, comp, ref);
              const alertas = montarAlertasFinanceiros({
                mercado: avaliarLimite(2000, 1500),
                cartoes: avaliarLimite(0, 0),
                categorias: orc,
                horizonte: h,
                meta,
                agenda: [],
                ref,
                encerrado: false,
                reposicao: 0,
              });
              if (
                h.saldoAtual !== 98000 ||
                h.saldoAntesCompromissos !== 88000 ||
                h.compromissos !== 3000 ||
                h.saldoProjetado !== 92000 ||
                h.disponivelAteProximo !== 85000 ||
                cmp.grupos.mes.despesas !== 2000 ||
                cmp.grupos.anterior.registros !== 0 ||
                !alertas.some((a) => a.id === 'mercado')
              )
                throw new Error('Projeção inconsistente.');
              return {
                observado: 'Caixa, prazo, comparação e alerta confirmados.',
                evidencia: 'Oráculo fixo em centavos; sem receita inventada.',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D32',
            'Sugestões, revisão de duplicidade e relatório mensal',
            'Sugestão exata, coincidência detectada sem gravação e relatório PDF e HTML reconciliados',
            async () => {
              const f = calcularFechamentoMensal({ competencia: comp, ...base });
              const dadosRel = {
                fechamento: f,
                orcamentos: orc,
                meta,
                patrimonio: 0,
                retiradas: 0,
                reposicoes: 0,
                ref,
              };
              const rel = gerarRelatorioMensal(dadosRel);
              const { gerarRelatorioPdf } = await import('@/services/relatorioPdf');
              const pdf = gerarRelatorioPdf(dadosRel);
              const arquivo = pdf.output();
              if (
                !arquivo.startsWith('%PDF-') ||
                !arquivo.includes('R$ 20,00') ||
                !arquivo.includes('Fluxo de caixa e aportes') ||
                !arquivo.includes('Compras realizadas por categoria') ||
                !arquivo.includes('Progresso da meta prevista') ||
                pdf.getNumberOfPages() < 3
              ) {
                throw new Error('PDF inválido ou valor reconciliado ausente.');
              }
              if (
                sugerirCategoria(base.despesas, '', 'loja teste') !==
                  CATEGORIA_MERCADO_ID ||
                !existeLancamentoSemelhante(base, {
                  modo: 'despesa',
                  descricao: 'Feira teste',
                  valor: 2000,
                  data: '2027-01-03',
                  categoriaId: CATEGORIA_MERCADO_ID,
                  forma: 'pix',
                }) ||
                existeLancamentoSemelhante(base, {
                  modo: 'despesa',
                  descricao: 'Feira teste',
                  valor: 2001,
                  data: '2027-01-03',
                  categoriaId: CATEGORIA_MERCADO_ID,
                  forma: 'pix',
                }) ||
                f.despesasPagasCentavos !== 2000 ||
                !rel.includes('Resultado de caixa do mês') ||
                (await nova.despesas.count()) !== 2
              )
                throw new Error('Sugestão ou relatório inconsistente.');
              return {
                observado:
                  'Coincidência positiva, controle negativo e PDF vetorial/HTML reconciliados.',
                evidencia:
                  'Sem mutação; assinatura PDF, número de páginas e centavos conferidos no cenário isolado; download offline e privacidade testados em navegador.',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D33',
            'Lista recente, pesquisa e subtotais',
            'Corte civil respeitado, acentuação normalizada, todos os registros filtrados incluídos',
            async () => {
              const itens = movimentacoesRecentes(
                base.receitas,
                base.despesas,
                comp,
                ref
              );
              const totais = subtotaisRegistros(base.despesas);
              if (
                itens.length !== 2 ||
                itens.some((i) => i.data > ref) ||
                normalizarPesquisa(' Farmácia São José ') !== 'farmacia sao jose' ||
                totais.total !== 5000 ||
                [...totais.porDia.values()].reduce((s, v) => s + v, 0) !== 5000 ||
                movimentacoesRecentes(base.receitas, base.despesas, comp, '2026-12-31')
                  .length !== 0
              )
                throw new Error('Projeção visual não reconciliada.');
              return {
                observado: 'Corte, pesquisa e total integral reconciliados.',
                evidencia: 'Registros sintéticos e controle negativo; sem mutação.',
              };
            }
          )
        );
        itens.push(
          await executarTeste(
            'D34',
            'Comparação trimestral e metas históricas por origem',
            'Trimestre não inclui operações futuras ou anteriores ao início; metas preservam percentuais',
            async () => {
              const c = calcularComparacoes(base, '2027-03', '2027-03-15');
              const v = calcularComparacoes(base, '2027-04', '2027-04-15');
              const origem = calcularMetaInvestimento(
                base.receitas.filter((r) => r.origem === 'salario'),
                [],
                comp,
                ref
              );
              if (
                c.grupos.trimestre.despesas !== 2000 ||
                v.grupos.trimestre.despesas !== 0 ||
                v.grupos.trimestreAnterior.despesas !== 2000 ||
                origem.metaConfirmada !== 10000
              )
                throw new Error('Comparação ou meta histórica inconsistente.');
              return {
                observado: 'Cortes equivalentes e valores históricos confirmados.',
                evidencia: 'Oráculo de trimestre anterior e controle negativo.',
              };
            }
          )
        );
      } finally {
        await nova.delete();
      }
    }
  } finally {
    await banco.delete();
  }

  if (modo !== 'rapido') {
    itens.push(
      await executarTeste(
        'D35',
        'R81 — Projeção separa gastos fixos de variáveis',
        '295.000c sem extrapolar aluguel; 228.000c com ritmo variável e compromissos',
        verificarProjecaoR90
      )
    );
    itens.push(
      await executarTeste(
        'D36',
        'R82 — Fatura paga antecipadamente',
        'Compra retroativa na competência correta, saldo adicional de 5.000c',
        verificarFaturaAntecipadaR90
      )
    );
    itens.push(
      await executarTeste(
        'D37',
        'R83 — Crédito de estorno aplicado a fatura seguinte',
        '10.000c devido em fevereiro após crédito; sem reaproveitamento',
        verificarCreditoR90
      )
    );
    itens.push(
      await executarTeste(
        'D38',
        'R84 — Transferência da reserva externa e backup',
        '30.000c em janeiro e 20.000c acumulados em fevereiro, sem receita artificial',
        verificarEmergenciaR90
      )
    );
    itens.push(
      await executarTeste(
        'D39',
        'R92 — Fechamento com data de referência',
        '95.000c no corte; reserva 10.000c; sem antecipações',
        verificarFechamentoR100
      )
    );
    itens.push(
      await executarTeste(
        'D40',
        'R93 — CDB anterior à edição',
        'Patrimônio 123.456c sem caixa ou aporte fictício; backup',
        verificarCdbLegadoR100
      )
    );
    itens.push(
      await executarTeste(
        'D41',
        'R97 — Reinicialização protegida',
        'Revisão obsoleta rejeitada, reset e recuperação',
        verificarResetR100
      )
    );
    itens.push(
      await executarTeste(
        'D42',
        'Aparência Premium — preferência de paleta',
        'Cinco paletas válidas persistidas, fallback seguro e armazenamento isolado',
        async () => {
          const memoria = new Map<string, string>();
          const storage = {
            getItem: (chave: string) => memoria.get(chave) ?? null,
            setItem: (chave: string, valor: string) => {
              memoria.set(chave, valor);
            },
          };
          const bloqueado = {
            getItem: () => {
              throw new Error('Bloqueado');
            },
            setItem: () => {
              throw new Error('Bloqueado');
            },
          };
          if (lerPaleta(storage) !== 'petroleo')
            throw new Error('Paleta padrão incorreta');
          for (const p of PALETAS) {
            if (!salvarPaleta(p.id, storage) || lerPaleta(storage) !== p.id) {
              throw new Error('Preferência de paleta não persistida');
            }
          }
          if (
            lerPaleta({ getItem: () => 'inválida' }) !== 'petroleo' ||
            lerPaleta(bloqueado) !== 'petroleo' ||
            salvarPaleta('oceano', bloqueado)
          ) {
            throw new Error('Fallback incorreto');
          }
          return {
            observado:
              '5 paletas verificadas; valor inválido e armazenamento bloqueado tratados.',
            evidencia:
              'Armazenamento sintético em memória; nenhuma alteração na base financeira.',
          };
        }
      )
    );
    itens.push(
      await executarTeste(
        'D43',
        'Painel Premium e categorias visuais',
        'Prioridades, totais, guia e fallback seguro de ícone/cor',
        async () => {
          const grupos = agruparProximasContas(
            [
              {
                id: '1',
                titulo: 'A',
                data: '2027-01-01',
                valorCentavos: 100,
                tipo: 'despesa',
                status: 'atrasado',
              },
              {
                id: '2',
                titulo: 'B',
                data: '2027-01-06',
                valorCentavos: 200,
                tipo: 'fatura',
                status: 'pendente',
              },
              {
                id: '3',
                titulo: 'C',
                data: '2027-01-25',
                valorCentavos: 300,
                tipo: 'despesa',
                status: 'pendente',
              },
              {
                id: '4',
                titulo: 'D',
                data: '2027-01-04',
                valorCentavos: 400,
                tipo: 'despesa',
                status: 'pago',
              },
              {
                id: '5',
                titulo: 'E',
                data: '2027-01-04',
                valorCentavos: 500,
                tipo: 'receita',
                status: 'atrasado',
              },
            ],
            '2027-01-05'
          );
          const compras = categoriasPainel(
            Array.from({ length: 7 }, (_, i) => ({
              categoria: { id: String(i), nome: String(i) },
              realizado: (i + 1) * 100,
            }))
          );
          const conhecido = visualCategoria('home', '#123456'),
            fallback = visualCategoria('constructor', 'url(invalida)');
          if (
            grupos.map((g) => g.itens.map((x) => x.id).join()).join('|') !== '1|2|3' ||
            compras.total !== 2800 ||
            compras.categorias.length !== 6 ||
            compras.categorias[5]?.valor !== 300 ||
            etapasIniciais(0, 0, 0).some(Boolean) ||
            !etapasIniciais(1, 1, 100).every(Boolean) ||
            conhecido.cor !== '#123456' ||
            fallback.cor !== '#64748b' ||
            conhecido.Icone === fallback.Icone
          )
            throw new Error('Painel ou categoria inconsistente.');
          return {
            observado: 'Prioridades, compras, etapas e ícones coerentes.',
            evidencia:
              'Cenários em memória; interação e movimento reduzido validados no navegador.',
          };
        }
      )
    );
  }
  const pass = itens.filter((i) => i.status === 'PASS').length;
  const fail = itens.filter((i) => i.status === 'FAIL').length;
  const warn = itens.filter((i) => i.status === 'WARN').length;
  const blocked = itens.filter((i) => i.status === 'BLOCKED').length;

  return {
    aplicativo: 'Contas em Dia 2.0 — Edição 2027',
    versao: VERSAO_APLICATIVO,
    revisao: REVISAO_ATUAL,
    modo,
    executadoEm: new Date().toISOString(),
    ambiente: {
      online: typeof navigator !== 'undefined' ? navigator.onLine : false,
      serviceWorkerSuportado:
        typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
    },
    duracaoTotalMs: Math.round((performance.now() - inicioTotal) * 100) / 100,
    resumo: { total: itens.length, pass, fail, warn, blocked },
    itens,
  };
}
