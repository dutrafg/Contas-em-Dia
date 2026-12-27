import { alteracaoAtomica } from '@/data/database/alteracaoAtomica';
import { db, type ContasDatabase } from '@/data/database/schema';
import { recorrenciaSchema } from '@/domain/validation/schemas';
import { obterDiasNoMes } from '@/domain/finance/mercado';
import { obterPercentualReservaPadrao } from '@/domain/finance/receitas';
import type { Recorrencia, CompetenciaMensal } from '@/domain/types/finance';
import { notificarAlteracaoDados } from '@/services/crossTabSync';
import { gerarId } from '@/utils/id';

export async function salvarRecorrencia(
  entrada: Omit<Recorrencia, 'id' | 'criadoEm' | 'atualizadoEm'>,
  id?: string,
  database: ContasDatabase = db
) {
  const agora = new Date().toISOString();
  const registro = await alteracaoAtomica(database, async () => {
    const anterior = id ? await database.recorrencias.get(id) : undefined;
    if (id && !anterior) throw new Error('Recorrência não encontrada.');
    const novo = recorrenciaSchema.parse({
      ...entrada,
      id: id ?? gerarId('rr'),
      criadoEm: anterior?.criadoEm ?? agora,
      atualizadoEm: agora,
      competenciasGeradas: anterior?.competenciasGeradas ?? [],
    });
    if (
      novo.tipoRegistro === 'despesa' &&
      (!novo.categoriaId || novo.formaPagamento === 'credito')
    )
      throw new Error('Informe categoria e pagamento sem cartão.');
    if (
      novo.inicioCompetencia &&
      novo.fimCompetencia &&
      novo.fimCompetencia < novo.inicioCompetencia
    )
      throw new Error('Fim anterior ao início.');
    await database.recorrencias.put(novo);
    return novo;
  });
  if (database === db) notificarAlteracaoDados();
  return registro;
}

/** Prevê ocorrências sem marcá-las como pagas/recebidas. O registro de competências geradas
 * sobrevive à exclusão de uma ocorrência, impedindo sua recriação automática. */
export async function gerarRecorrenciasMes(
  competencia: CompetenciaMensal,
  database: ContasDatabase = db
) {
  const total = await alteracaoAtomica(database, async () => {
    let geradas = 0;
    const config = await database.configuracoes.get('principal');
    for (const r of await database.recorrencias.toArray()) {
      if (
        !r.ativa ||
        (r.inicioCompetencia && competencia < r.inicioCompetencia) ||
        (r.fimCompetencia && competencia > r.fimCompetencia) ||
        r.competenciasGeradas?.includes(competencia)
      )
        continue;
      const data = `${competencia}-${String(Math.min(r.diaMes, obterDiasNoMes(competencia))).padStart(2, '0')}`;
      const id = `${r.id}-${competencia}`;
      const agora = new Date().toISOString();
      const base = {
        id,
        descricao: r.descricao,
        valorCentavos: r.valorCentavos,
        competencia,
        recorrenciaId: r.id,
        criadoEm: agora,
        atualizadoEm: agora,
      };
      if (r.tipoRegistro === 'receita') {
        const origem = r.origemReceita ?? 'outra';
        if (!(await database.receitas.get(id))) {
          await database.receitas.add({
            ...base,
            origem,
            dataPrevista: data,
            situacao: 'prevista',
            percentualReservaAplicado: obterPercentualReservaPadrao(
              origem,
              config ?? { percentualReservaSalario: 10, percentualReservaPersonal: 30 }
            ),
            valorReservadoCentavos: 0,
          });
          geradas++;
        }
      } else {
        if (
          !r.categoriaId ||
          !(await database.categorias.get(r.categoriaId)) ||
          r.formaPagamento === 'credito'
        )
          throw new Error('Categoria ou forma de pagamento inválida na recorrência.');
        if (!(await database.despesas.get(id))) {
          await database.despesas.add({
            ...base,
            categoriaId: r.categoriaId,
            data,
            formaPagamento: r.formaPagamento ?? 'pix',
            tipo: 'fixa',
            situacao: 'prevista',
          });
          geradas++;
        }
      }
      await database.recorrencias.put({
        ...r,
        competenciasGeradas: [...(r.competenciasGeradas ?? []), competencia],
        atualizadoEm: agora,
      });
    }
    return geradas;
  });
  if (database === db && total) notificarAlteracaoDados();
  return total;
}
