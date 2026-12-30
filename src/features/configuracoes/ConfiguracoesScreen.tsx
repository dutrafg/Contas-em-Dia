import { lazy, Suspense, useRef, useState } from 'react';
import {
  Archive,
  Database,
  Download,
  FileSpreadsheet,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sun,
  Upload,
} from 'lucide-react';
import { Paletas } from './Paletas';
import { useApp } from '@/app/useApp';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/useToast';
import { VERSAO_ESQUEMA_ATUAL } from '@/data/database/schema';
import { REVISAO_ATUAL, VERSAO_APLICATIVO } from '@/data/database/seed';
import {
  atualizarConfiguracao,
  reinicializarBaseFinanceira,
} from '@/data/repositories/configuracaoRepository';
import {
  alternarArquivoCategoria,
  criarCategoria,
} from '@/data/repositories/despesaRepository';
import { formatarDataBR } from '@/domain/finance/date';
import type { TemaPreferido } from '@/domain/types/finance';
const DiagnosticoPanel = lazy(() =>
  import('@/features/diagnostico/DiagnosticoPanel').then((m) => ({
    default: m.DiagnosticoPanel,
  }))
);
import { useDadosFinanceiros } from '@/hooks/useDadosFinanceiros';
import {
  exportarBackupJson,
  exportarLancamentosCsv,
  obterRevisaoBanco,
  restaurarBackupSeguro,
  validarBackupJson,
  type ResumoValidacaoBackup,
} from '@/services/backupService';

const OPCOES_TEMA: Array<{ id: TemaPreferido; rotulo: string; icone: typeof Sun }> = [
  { id: 'auto', rotulo: 'Automático', icone: Monitor },
  { id: 'light', rotulo: 'Claro', icone: Sun },
  { id: 'dark', rotulo: 'Escuro', icone: Moon },
];

function baixarArquivo(conteudo: string, nome: string, mime: string) {
  const blob = new Blob([conteudo], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

export function ConfiguracoesScreen() {
  const { configuracao, armazenamentoPersistente, alterarTema } = useApp();
  const { notificar } = useToast();
  const dados = useDadosFinanceiros();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [percSalario, setPercSalario] = useState(
    String(configuracao?.percentualReservaSalario ?? 10)
  );
  const [percPersonal, setPercPersonal] = useState(
    String(configuracao?.percentualReservaPersonal ?? 30)
  );
  const [novaCatNome, setNovaCatNome] = useState('');
  const [novaCatCor, setNovaCatCor] = useState('#2563eb');

  const [backupPendenteJson, setBackupPendenteJson] = useState<string | null>(null);
  const [resumoBackup, setResumoBackup] = useState<ResumoValidacaoBackup | null>(null);
  const [revisaoConfirmacao, setRevisaoConfirmacao] = useState<number | undefined>(
    undefined
  );
  const [modalReset, setModalReset] = useState(false);
  const operacaoRef = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  async function operar(acao: () => Promise<void>) {
    if (operacaoRef.current) return;
    operacaoRef.current = true;
    setOcupado(true);
    try {
      await acao();
    } catch (err) {
      notificar(
        err instanceof Error ? err.message : 'Não foi possível concluir a operação.',
        'error'
      );
    } finally {
      operacaoRef.current = false;
      setOcupado(false);
    }
  }

  const temaAtual = configuracao?.tema ?? 'auto';

  async function salvarRegrasReserva(e: React.FormEvent) {
    e.preventDefault();
    const s = Number(percSalario);
    const p = Number(percPersonal);
    if (
      !Number.isFinite(s) ||
      !Number.isFinite(p) ||
      s < 0 ||
      s > 100 ||
      p < 0 ||
      p > 100
    ) {
      notificar('Informe percentuais entre 0% e 100%.', 'error');
      return;
    }
    await atualizarConfiguracao({
      percentualReservaSalario: s,
      percentualReservaPersonal: p,
    });
    notificar(
      'Percentuais salvos para novos recebimentos (histórico preservado).',
      'success'
    );
  }

  async function adicionarCategoria(e: React.FormEvent) {
    e.preventDefault();
    if (!novaCatNome.trim()) return;
    await criarCategoria(novaCatNome, novaCatCor);
    setNovaCatNome('');
    notificar('Categoria criada.', 'success');
  }

  async function handleExportarJson() {
    await operar(async () => {
      const json = await exportarBackupJson();
      baixarArquivo(
        json,
        `contas-em-dia-backup-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json'
      );
      await atualizarConfiguracao({ ultimoBackupSolicitadoEm: new Date().toISOString() });
      notificar(
        'Download do backup JSON solicitado. Confira o arquivo salvo.',
        'success'
      );
    });
  }

  async function handleExportarCsv() {
    const csv = await exportarLancamentosCsv();
    baixarArquivo(
      csv,
      `contas-em-dia-lancamentos-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8'
    );
    notificar('Exportação CSV concluída.', 'success');
  }

  async function handleSelecionarBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    try {
      const texto = await arquivo.text();
      const validacao = validarBackupJson(texto);
      if (!validacao.valido) {
        notificar(validacao.erro ?? 'Arquivo de backup inválido.', 'error');
        e.target.value = '';
        return;
      }
      setRevisaoConfirmacao(await obterRevisaoBanco());
      setBackupPendenteJson(texto);
      setResumoBackup(validacao);
    } catch (err) {
      notificar(err instanceof Error ? err.message : 'Falha ao ler o arquivo.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function confirmarRestauracao() {
    if (!backupPendenteJson) return;
    await operar(async () => {
      const { backupPreventivoJson } = await restaurarBackupSeguro(
        backupPendenteJson,
        undefined,
        { revisaoEsperada: revisaoConfirmacao }
      );
      baixarArquivo(
        backupPreventivoJson,
        `contas-em-dia-preventivo-${Date.now()}.json`,
        'application/json'
      );
      setBackupPendenteJson(null);
      setResumoBackup(null);
      notificar(
        'Backup restaurado atomicamente. Download da cópia preventiva solicitado; confira o arquivo.',
        'success'
      );
    });
  }

  async function confirmarReset() {
    await operar(async () => {
      const revisao = await obterRevisaoBanco();
      const json = await exportarBackupJson();
      if (!validarBackupJson(json).valido)
        throw new Error('Não foi possível validar a cópia preventiva.');
      baixarArquivo(
        json,
        'contas-em-dia-preventivo-' + Date.now() + '.json',
        'application/json'
      );
      await reinicializarBaseFinanceira(undefined, revisao);
      setModalReset(false);
      notificar('Base reinicializada para R$ 0,00. Confira o backup preventivo.', 'info');
    });
  }

  return (
    <div className="space-y-6">
      <nav
        aria-label="Seções de configurações"
        className="grid grid-cols-1 gap-1 sm:grid-cols-3 lg:grid-cols-6"
      >
        {[
          { href: '#cfg-preferencias', rotulo: 'Preferências' },
          { href: '#cfg-categorias', rotulo: 'Categorias' },
          { href: '#cfg-regras', rotulo: 'Regras financeiras' },
          { href: '#cfg-dados', rotulo: 'Dados e backups' },
          { href: '#cfg-avancado', rotulo: 'Diagnóstico' },
          { href: '#cfg-sobre', rotulo: 'Sobre' },
        ].map((sec) => (
          <a
            key={sec.href}
            href={sec.href}
            className="inline-flex min-h-[38px] items-center rounded-pill border border-line-subtle bg-surface-primary px-3.5 text-xs font-medium text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary"
          >
            {sec.rotulo}
          </a>
        ))}
      </nav>

      <div id="cfg-preferencias" className="scroll-mt-20" />
      {/* Aparência */}
      <Card>
        <h2 className="text-base font-semibold text-ink-primary">Aparência</h2>
        <div
          role="radiogroup"
          aria-label="Seleção de tema"
          className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {OPCOES_TEMA.map((opcao) => {
            const Icone = opcao.icone;
            const selecionado = temaAtual === opcao.id;
            return (
              <button
                key={opcao.id}
                type="button"
                role="radio"
                aria-checked={selecionado}
                onClick={() => void alterarTema(opcao.id)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-control border px-4 text-sm font-medium transition-colors ${
                  selecionado
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-line-subtle bg-surface-canvas text-ink-primary hover:bg-surface-secondary'
                }`}
              >
                <Icone className="h-4 w-4" aria-hidden="true" />
                <span>{opcao.rotulo}</span>
              </button>
            );
          })}
        </div>
        <Paletas />
      </Card>

      <div id="cfg-regras" className="scroll-mt-20" />
      {/* Regras de reserva */}
      <Card>
        <h2 className="text-base font-semibold text-ink-primary">
          Regras de reserva automática (início{' '}
          {configuracao
            ? formatarDataBR(configuracao.dataInicioAcompanhamento)
            : '01/01/2027'}
          )
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Alterações afetam apenas novos recebimentos e nunca modificam retroativamente o
          histórico salvo.
        </p>
        <form
          onSubmit={salvarRegrasReserva}
          className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end"
        >
          <Input
            label="Reserva do salário (%)"
            type="number"
            min={0}
            max={100}
            value={percSalario}
            onChange={(e) => setPercSalario(e.target.value)}
          />
          <Input
            label="Reserva personal trainer (%)"
            type="number"
            min={0}
            max={100}
            value={percPersonal}
            onChange={(e) => setPercPersonal(e.target.value)}
          />
          <Button type="submit">Salvar percentuais</Button>
        </form>
      </Card>

      <div id="cfg-categorias" className="scroll-mt-20" />
      {/* Categorias */}
      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-ink-primary">
          Categorias ({dados.categorias.length})
        </h2>
        <form onSubmit={adicionarCategoria} className="flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1">
            <Input
              label="Nova categoria"
              value={novaCatNome}
              onChange={(e) => setNovaCatNome(e.target.value)}
              placeholder="Ex.: Pets"
            />
          </div>
          <div className="w-20">
            <Input
              label="Cor"
              type="color"
              value={novaCatCor}
              onChange={(e) => setNovaCatCor(e.target.value)}
            />
          </div>
          <Button type="submit">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Criar
          </Button>
        </form>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {dados.categorias.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between rounded-control border border-line-subtle bg-surface-canvas px-3 py-2 text-sm"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: cat.cor }}
                  aria-hidden="true"
                />
                <span className={cat.arquivada ? 'line-through text-ink-muted' : ''}>
                  {cat.nome}
                </span>
                {cat.arquivada && <Badge tone="neutral">Arquivada</Badge>}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await alternarArquivoCategoria(cat.id);
                  notificar(
                    cat.arquivada
                      ? 'Categoria reativada.'
                      : 'Categoria arquivada (histórico preservado).',
                    'info'
                  );
                }}
                aria-label={`${cat.arquivada ? 'Reativar' : 'Arquivar'} ${cat.nome}`}
                className="flex h-9 w-9 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-secondary"
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <div id="cfg-dados" className="scroll-mt-20" />
      {/* Backup, restauração e CSV */}
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              Backup, restauração e exportação
            </h2>
            <p className="text-xs text-ink-secondary">
              Persistência do navegador:{' '}
              {armazenamentoPersistente === true
                ? 'Confirmada'
                : armazenamentoPersistente === false
                  ? 'Não garantida'
                  : 'Não verificável'}
              .
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button disabled={ocupado} onClick={() => void handleExportarJson()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Exportar backup JSON
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Restaurar backup JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleSelecionarBackup(e)}
          />
          <Button variant="secondary" onClick={() => void handleExportarCsv()}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Exportar CSV
          </Button>
          <Button variant="danger" onClick={() => setModalReset(true)}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reinicializar base
          </Button>
        </div>

        <div className="flex items-start gap-3 rounded-control border border-line-subtle bg-surface-canvas p-3 text-xs text-ink-secondary">
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-semantic-warning"
            aria-hidden="true"
          />
          <p>
            Dados locais permanecem neste dispositivo e não equivalem automaticamente a
            armazenamento criptografado. Limpezas do navegador podem apagar o IndexedDB;
            mantenha backups JSON atualizados em local protegido. Os dados pertencem à
            origem (endereço) e ao perfil do navegador. Use a PWA no endereço HTTPS
            oficial para dados reais; o HTML de teste tem banco separado.
          </p>
        </div>
      </Card>

      {/* Central de Diagnóstico */}
      <section id="cfg-avancado" className="scroll-mt-20 space-y-3">
        <Card>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-ink-primary">
              Avançado — Central de Diagnóstico e auditoria local
            </summary>
            <p className="mt-1 text-xs text-ink-secondary">
              Ferramenta técnica de verificação de integridade financeira, cálculos e
              armazenamento local.
            </p>
            <div className="mt-4">
              <Suspense
                fallback={
                  <p className="text-xs text-ink-muted">
                    Carregando Central de Diagnóstico...
                  </p>
                }
              >
                <DiagnosticoPanel />
              </Suspense>
            </div>
          </details>
        </Card>
      </section>

      <p id="cfg-sobre" className="scroll-mt-20 text-center text-xs text-ink-muted">
        Contas em Dia {VERSAO_APLICATIVO} — {REVISAO_ATUAL} · Banco v
        {VERSAO_ESQUEMA_ATUAL}
      </p>

      {/* Modal confirmação de restauração */}
      <Modal
        aberto={Boolean(resumoBackup)}
        titulo="Confirmar restauração de backup"
        onFechar={() => {
          if (operacaoRef.current) return;
          setResumoBackup(null);
          setBackupPendenteJson(null);
        }}
      >
        {resumoBackup?.totais && (
          <div className="space-y-3 text-sm">
            <p className="text-ink-secondary">
              Backup validado (versão {resumoBackup.versaoApp}, esquema v
              {resumoBackup.versaoEsquema}). Um backup preventivo da base atual será
              gerado na mesma transação antes da substituição; o download será solicitado
              após a confirmação. Confira o arquivo salvo.
            </p>
            <ul className="space-y-1 rounded-control bg-surface-canvas p-3 text-xs">
              <li>Receitas: {resumoBackup.totais.receitas}</li>
              <li>Despesas: {resumoBackup.totais.despesas}</li>
              <li>Cartões: {resumoBackup.totais.cartoes}</li>
              <li>Investimentos: {resumoBackup.totais.investimentos}</li>
              <li>Emergências: {resumoBackup.totais.emergencias}</li>
              <li>Categorias: {resumoBackup.totais.categorias}</li>
            </ul>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => {
                  setResumoBackup(null);
                  setBackupPendenteJson(null);
                }}
              >
                Cancelar
              </Button>
              <Button disabled={ocupado} onClick={() => void confirmarRestauracao()}>
                Restaurar atomicamente
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal reinicialização segura */}
      <Modal
        aberto={modalReset}
        titulo="Reinicializar base financeira"
        onFechar={() => {
          if (!operacaoRef.current) setModalReset(false);
        }}
      >
        <div className="space-y-4 text-sm">
          <p className="text-ink-secondary">
            Esta ação apaga todos os lançamentos locais e restaura a base zerada de 2027.
            Exporte e confira um backup JSON antes de continuar. A confirmação também
            solicita uma cópia preventiva.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() => void handleExportarJson()}
            >
              Fazer backup primeiro
            </Button>
            <Button
              variant="danger"
              disabled={ocupado}
              onClick={() => void confirmarReset()}
            >
              Confirmar reinicialização
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
