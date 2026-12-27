import { formatarDataBR, referenciaCompetencia } from '@/domain/finance/date';
import { useMemo, useState } from 'react';
import { Landmark, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/useToast';
import {
  atualizarConfiguracao,
  tentarAtualizarCdiPublico,
} from '@/data/repositories/configuracaoRepository';
import {
  conciliarSaldoBanco,
  criarInvestimentoCdb,
  registrarAporte,
  registrarReposicaoEmergencia,
  registrarResgate,
  registrarRetiradaEmergencia,
} from '@/data/repositories/investimentoRepository';
import { resumirEmergencias } from '@/domain/finance/emergencia';
import { calcularPosicaoCdb } from '@/domain/finance/investimentos';
import { formatarMoedaBRL, reaisParaCentavos } from '@/domain/finance/money';
import { resumirReceitasCompetencia } from '@/domain/finance/receitas';
import type { Aporte, Emergencia } from '@/domain/types/finance';
import { EmergenciaTab } from '@/features/investimentos/EmergenciaTab';
import { ReservasTab } from '@/features/investimentos/ReservasTab';
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';

type AbaInvestimentos = 'cdb' | 'reservas' | 'emergencia';

export function InvestimentosScreen() {
  const { competencia, configuracao } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();

  const [aba, setAba] = useState<AbaInvestimentos>('cdb');
  const [modalCdb, setModalCdb] = useState(false);
  const [modalAporte, setModalAporte] = useState(false);
  const [modalResgate, setModalResgate] = useState(false);
  const [modalConciliar, setModalConciliar] = useState<string | null>(null);
  const [modalEmergencia, setModalEmergencia] = useState(false);

  // Forms
  const [cdbNome, setCdbNome] = useState('CDB Liquidez Diária Inter');
  const [cdbCdi, setCdbCdi] = useState('100');
  const [cdbData, setCdbData] = useState(`${competencia}-05`);
  const [cdbLiquidez, setCdbLiquidez] = useState<'diaria' | 'no_vencimento'>('diaria');

  const [apInvId, setApInvId] = useState('');
  const [apValor, setApValor] = useState('');
  const [apData, setApData] = useState(`${competencia}-05`);
  const [apOrigem, setApOrigem] = useState<Aporte['origemRecurso']>('reserva_salario');
  const [apReservaId, setApReservaId] = useState('');

  const [resgInvId, setResgInvId] = useState('');
  const [resgValor, setResgValor] = useState('');
  const [resgData, setResgData] = useState(`${competencia}-15`);
  const [resgMotivo, setResgMotivo] = useState('');

  const [dataConciliacao, setDataConciliacao] = useState(
    referenciaCompetencia(competencia)
  );
  const [saldoBancoInput, setSaldoBancoInput] = useState('');
  const [cdiManualInput, setCdiManualInput] = useState(
    configuracao?.taxaCdiAnualManual ? String(configuracao.taxaCdiAnualManual) : ''
  );

  const [emgData, setEmgData] = useState(`${competencia}-10`);
  const [emgValor, setEmgValor] = useState('');
  const [emgMotivo, setEmgMotivo] = useState('');
  const [emgOrigem, setEmgOrigem] =
    useState<Emergencia['origemReserva']>('externa_pre_2027');

  const dataRef = referenciaCompetencia(competencia);

  const posicoes = useMemo(
    () =>
      dados.investimentos.map((inv) => ({
        investimento: inv,
        posicao: calcularPosicaoCdb(
          inv,
          dados.aportes,
          dados.resgates,
          {
            taxaCdiAnualConstante: configuracao?.taxaCdiAnualManual,
            serieHistoricaCdi: configuracao?.serieHistoricaCdi,
          },
          dataRef
        ),
      })),
    [dados.investimentos, dados.aportes, dados.resgates, configuracao, dataRef]
  );

  const patrimonioTotal = posicoes.reduce(
    (acc, item) => acc + item.posicao.patrimonioConsideradoCentavos,
    0
  );

  const resumoReservasMes = useMemo(
    () =>
      resumirReceitasCompetencia(
        dados.receitas.filter(
          (r) =>
            r.competencia === competencia &&
            (r.dataRecebimento ?? r.dataPrevista) <= dataRef
        ),
        dados.reservas.filter(
          (r) =>
            r.competencia === competencia &&
            dados.receitas.some(
              (rec) =>
                rec.id === r.receitaId &&
                (rec.dataRecebimento ?? rec.dataPrevista) <= dataRef
            )
        ),
        dados.aportes.filter((a) => a.competencia === competencia && a.data <= dataRef)
      ),
    [dados.receitas, dados.reservas, dados.aportes, competencia, dataRef]
  );

  const resumoEmergencia = useMemo(
    () =>
      resumirEmergencias(
        dados.emergencias.filter((e) => e.dataRetirada <= dataRef),
        competencia
      ),
    [dados.emergencias, competencia, dataRef]
  );

  async function salvarCdb(e: React.FormEvent) {
    e.preventDefault();
    await criarInvestimentoCdb({
      nome: cdbNome,
      instituicao: configuracao?.instituicaoCdbPadrao ?? 'Banco Inter',
      percentualCdi: Number(cdbCdi) || 100,
      dataInicio: cdbData,
      liquidez: cdbLiquidez,
    });
    setModalCdb(false);
    notificar('CDB Banco Inter cadastrado.', 'success');
  }

  async function salvarAporte(e: React.FormEvent) {
    e.preventDefault();
    try {
      await registrarAporte({
        investimentoId: apInvId,
        data: apData,
        valorCentavos: reaisParaCentavos(apValor),
        origemRecurso: apOrigem,
        reservaId: apReservaId || undefined,
      });
      setModalAporte(false);
      setApValor('');
      setApReservaId('');
      notificar('Aporte registrado no patrimônio 2027.', 'success');
    } catch {
      notificar('Informe investimento e valor válido.', 'error');
    }
  }

  async function salvarResgate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await registrarResgate({
        investimentoId: resgInvId,
        data: resgData,
        valorBrutoCentavos: reaisParaCentavos(resgValor),
        motivo: resgMotivo || undefined,
      });
      setModalResgate(false);
      setResgValor('');
      setResgMotivo('');
      notificar('Resgate registrado.', 'info');
    } catch {
      notificar('Verifique os dados do resgate.', 'error');
    }
  }

  async function salvarConciliacao(e: React.FormEvent) {
    e.preventDefault();
    if (!modalConciliar) return;
    try {
      await conciliarSaldoBanco(
        modalConciliar,
        reaisParaCentavos(saldoBancoInput),
        dataConciliacao
      );
      setModalConciliar(null);
      setSaldoBancoInput('');
      notificar('Saldo real do Banco Inter conciliado.', 'success');
    } catch {
      notificar('Valor de saldo inválido.', 'error');
    }
  }

  async function salvarEmergencia(e: React.FormEvent) {
    e.preventDefault();
    try {
      await registrarRetiradaEmergencia({
        dataRetirada: emgData,
        valorRetiradoCentavos: reaisParaCentavos(emgValor),
        motivo: emgMotivo,
        origemReserva: emgOrigem,
      });
      setModalEmergencia(false);
      setEmgValor('');
      setEmgMotivo('');
      notificar(
        'Retirada da reserva de emergência registrada (sem contar como receita).',
        'info'
      );
    } catch {
      notificar('Preencha valor e motivo da retirada.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-control border border-line-subtle bg-surface-primary p-1">
          {(
            [
              { id: 'cdb', rotulo: 'CDB Banco Inter' },
              { id: 'reservas', rotulo: 'Reservas' },
              { id: 'emergencia', rotulo: 'Emergência' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setAba(item.id)}
              className={`min-h-[38px] rounded-control px-3 text-xs font-medium sm:text-sm ${
                aba === item.id
                  ? 'bg-accent text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {item.rotulo}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {aba === 'emergencia' ? (
            <Button onClick={() => setModalEmergencia(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Registrar retirada
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setModalCdb(true)}>
                <Landmark className="h-4 w-4" aria-hidden="true" />
                Novo CDB
              </Button>
              {dados.investimentos.length > 0 && (
                <>
                  <Button
                    onClick={() => {
                      setApInvId(dados.investimentos[0]?.id ?? '');
                      setModalAporte(true);
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Aportar
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setResgInvId(dados.investimentos[0]?.id ?? '');
                      setModalResgate(true);
                    }}
                  >
                    Resgatar
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* ABA CDB BANCO INTER */}
      {aba === 'cdb' && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-ink-muted">
                  Patrimônio investido (Edição 2027)
                </p>
                <p className="tabular-money mt-1 text-3xl font-semibold text-ink-primary">
                  {formatarMoedaBRL(patrimonioTotal)}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  CDI de referência:{' '}
                  {configuracao?.taxaCdiAnualManual
                    ? `${configuracao.taxaCdiAnualManual}% a.a. (${configuracao.dataTaxaCdiManual ? formatarDataBR(configuracao.dataTaxaCdiManual) : 'manual'})`
                    : 'Não informado — estimativas de rendimento só são calculadas com taxa real.'}
                </p>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <Input
                  label="CDI anual (%)"
                  value={cdiManualInput}
                  onChange={(e) => setCdiManualInput(e.target.value)}
                  placeholder="Ex.: 11.25"
                />
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const num = Number(cdiManualInput.replace(',', '.'));
                    if (!Number.isFinite(num) || num <= 0) {
                      notificar('Informe uma taxa CDI válida.', 'error');
                      return;
                    }
                    await atualizarConfiguracao({
                      taxaCdiAnualManual: num,
                      dataTaxaCdiManual: dataRef,
                    });
                    notificar('Taxa CDI manual salva.', 'success');
                  }}
                >
                  Salvar CDI
                </Button>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const res = await tentarAtualizarCdiPublico();
                      setCdiManualInput(String(res.taxa));
                      notificar(
                        `CDI atualizado via BCB: ${res.taxa}% (${formatarDataBR(res.data)}).`,
                        'success'
                      );
                    } catch {
                      notificar(
                        'Sem conexão com BCB; dados locais anteriores preservados.',
                        'info'
                      );
                    }
                  }}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Atualizar BCB
                </Button>
              </div>
            </div>
          </Card>

          {posicoes.length === 0 ? (
            <EmptyState
              icone={<Landmark className="h-6 w-6" aria-hidden="true" />}
              titulo="Nenhum CDB cadastrado"
              descricao="Cadastre seu CDB do Banco Inter para registrar aportes, conciliar o saldo real e estimar IR e IOF."
              acao={<Button onClick={() => setModalCdb(true)}>Cadastrar CDB</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {posicoes.map(({ investimento, posicao }) => (
                <Card key={investimento.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-ink-primary">
                        {investimento.nome}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        {investimento.instituicao} · {investimento.percentualCdi}% CDI ·{' '}
                        {investimento.liquidez === 'diaria'
                          ? 'Liquidez diária'
                          : 'No vencimento'}
                      </p>
                    </div>
                    <Badge
                      tone={
                        posicao.origemPatrimonio === 'banco_real' ? 'positive' : 'info'
                      }
                    >
                      {posicao.origemPatrimonio === 'banco_real'
                        ? 'Saldo real (banco)'
                        : posicao.origemPatrimonio === 'estimado_cdi'
                          ? 'Estimativa CDI'
                          : posicao.origemPatrimonio === 'banco_conciliado_ajustado'
                            ? 'Saldo anterior ajustado (estimativa)'
                            : 'Capital aportado'}
                    </Badge>
                  </div>

                  {posicao.dataSaldoInformadoBanco && (
                    <p className="text-xs text-ink-secondary">
                      Último saldo confirmado:{' '}
                      {formatarMoedaBRL(posicao.saldoInformadoBancoCentavos ?? 0)} (
                      {formatarDataBR(posicao.dataSaldoInformadoBanco)}).{' '}
                      {posicao.conciliacaoDesatualizada &&
                        'Valor exibido ajustado por movimentações, não confirmado pelo banco.'}
                    </p>
                  )}
                  {posicao.possuiLacunasCdi && (
                    <p className="text-xs text-semantic-warning">
                      Série CDI com lacunas. Estimativa não corresponde a saldo bancário
                      exato.
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">Total aportado</p>
                      <p className="tabular-money mt-0.5 font-semibold text-ink-primary">
                        {formatarMoedaBRL(posicao.totalAportadoCentavos)}
                      </p>
                    </div>
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">Patrimônio exibido</p>
                      <p className="tabular-money mt-0.5 font-semibold text-semantic-positive">
                        {formatarMoedaBRL(posicao.patrimonioConsideradoCentavos)}
                      </p>
                    </div>
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">Rendimento líquido est.</p>
                      <p className="tabular-money mt-0.5 font-semibold text-ink-primary">
                        {formatarMoedaBRL(posicao.rendimentoLiquidoEstimadoCentavos)}
                      </p>
                    </div>
                    <div className="rounded-control bg-surface-canvas p-2.5">
                      <p className="text-ink-muted">IR + IOF estimados</p>
                      <p className="tabular-money mt-0.5 font-semibold text-ink-secondary">
                        {formatarMoedaBRL(
                          posicao.irEstimadoCentavos + posicao.iofEstimadoCentavos
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDataConciliacao(dataRef);
                        setModalConciliar(investimento.id);
                      }}
                    >
                      Conciliar saldo com Banco Inter
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA RESERVAS 2027 */}
      {aba === 'reservas' && (
        <ReservasTab
          competencia={competencia}
          percentualCumprimento={resumoReservasMes.percentualCumprimento}
          reservaObrigatoriaTotalCentavos={
            resumoReservasMes.reservaObrigatoriaTotalCentavos
          }
          aportesRealizadosCentavos={resumoReservasMes.aportesRealizadosCentavos}
          reservaPendenteCentavos={resumoReservasMes.reservaPendenteCentavos}
        />
      )}

      {/* ABA PROTEÇÃO DA RESERVA DE EMERGÊNCIA */}
      {aba === 'emergencia' && (
        <EmergenciaTab
          emergencias={dados.emergencias}
          resumoEmergencia={resumoEmergencia}
          onReporIntegral={async (emergenciaId, pendente) => {
            await registrarReposicaoEmergencia(emergenciaId, pendente);
            notificar('Reposição integral registrada.', 'success');
          }}
        />
      )}

      {/* MODAIS */}
      <Modal aberto={modalCdb} titulo="Cadastrar CDB" onFechar={() => setModalCdb(false)}>
        <form onSubmit={salvarCdb} className="space-y-3">
          <Input
            label="Nome do CDB"
            required
            value={cdbNome}
            onChange={(e) => setCdbNome(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="% do CDI"
              type="number"
              required
              value={cdbCdi}
              onChange={(e) => setCdbCdi(e.target.value)}
            />
            <Input
              label="Data de início"
              type="date"
              required
              value={cdbData}
              onChange={(e) => setCdbData(e.target.value)}
            />
          </div>
          <Select
            label="Liquidez"
            value={cdbLiquidez}
            onChange={(e) => setCdbLiquidez(e.target.value as 'diaria' | 'no_vencimento')}
          >
            <option value="diaria">Liquidez diária</option>
            <option value="no_vencimento">No vencimento</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalCdb(false)}>
              Cancelar
            </Button>
            <Button type="submit">Salvar CDB</Button>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={modalAporte}
        titulo="Registrar aporte"
        onFechar={() => setModalAporte(false)}
      >
        <form onSubmit={salvarAporte} className="space-y-3">
          <Select
            label="CDB de destino"
            value={apInvId}
            onChange={(e) => setApInvId(e.target.value)}
          >
            {dados.investimentos.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.nome} ({inv.percentualCdi}% CDI)
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor (R$)"
              required
              value={apValor}
              onChange={(e) => setApValor(e.target.value)}
              placeholder="0,00"
            />
            <Input
              label="Data"
              type="date"
              required
              value={apData}
              onChange={(e) => setApData(e.target.value)}
            />
          </div>
          <Select
            label="Origem do recurso"
            value={apOrigem}
            onChange={(e) => setApOrigem(e.target.value as Aporte['origemRecurso'])}
          >
            <option value="reserva_salario">Reserva do salário</option>
            <option value="reserva_personal">Reserva de personal</option>
            <option value="extra">Aporte extra</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalAporte(false)}>
              Cancelar
            </Button>
            <Button type="submit">Confirmar aporte</Button>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={modalResgate}
        titulo="Registrar resgate"
        onFechar={() => setModalResgate(false)}
      >
        <form onSubmit={salvarResgate} className="space-y-3">
          <Select
            label="CDB"
            value={resgInvId}
            onChange={(e) => setResgInvId(e.target.value)}
          >
            {dados.investimentos.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.nome}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor bruto (R$)"
              required
              value={resgValor}
              onChange={(e) => setResgValor(e.target.value)}
              placeholder="0,00"
            />
            <Input
              label="Data"
              type="date"
              required
              value={resgData}
              onChange={(e) => setResgData(e.target.value)}
            />
          </div>
          <Input
            label="Motivo (opcional)"
            value={resgMotivo}
            onChange={(e) => setResgMotivo(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalResgate(false)}>
              Cancelar
            </Button>
            <Button type="submit">Confirmar resgate</Button>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={Boolean(modalConciliar)}
        titulo="Conciliar saldo real com Banco Inter"
        onFechar={() => setModalConciliar(null)}
      >
        <form onSubmit={salvarConciliacao} className="space-y-3">
          <Input
            label="Data do saldo confirmado"
            type="date"
            value={dataConciliacao}
            onChange={(e) => setDataConciliacao(e.target.value)}
            required
          />

          <Input
            label="Saldo líquido exibido no aplicativo Banco Inter (R$)"
            required
            value={saldoBancoInput}
            onChange={(e) => setSaldoBancoInput(e.target.value)}
            placeholder="0,00"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalConciliar(null)}>
              Cancelar
            </Button>
            <Button type="submit">Salvar saldo real</Button>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={modalEmergencia}
        titulo="Registrar retirada da reserva de emergência"
        onFechar={() => setModalEmergencia(false)}
      >
        <form onSubmit={salvarEmergencia} className="space-y-3">
          <Input
            label="Motivo"
            required
            value={emgMotivo}
            onChange={(e) => setEmgMotivo(e.target.value)}
            placeholder="Ex.: Despesa médica inesperada"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor (R$)"
              required
              value={emgValor}
              onChange={(e) => setEmgValor(e.target.value)}
              placeholder="0,00"
            />
            <Input
              label="Data"
              type="date"
              required
              value={emgData}
              onChange={(e) => setEmgData(e.target.value)}
            />
          </div>
          <Select
            label="Origem da reserva"
            value={emgOrigem}
            onChange={(e) => setEmgOrigem(e.target.value as Emergencia['origemReserva'])}
          >
            <option value="externa_pre_2027">Reserva externa (anterior a 2027)</option>
            <option value="reserva_2027">Reserva acumulada em 2027</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalEmergencia(false)}>
              Cancelar
            </Button>
            <Button type="submit">Registrar retirada</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
