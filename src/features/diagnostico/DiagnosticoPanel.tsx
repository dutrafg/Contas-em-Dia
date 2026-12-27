import { useState } from 'react';
import { Activity, Download, Play } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  executarDiagnostico,
  type ModoDiagnostico,
  type RelatorioDiagnostico,
} from '@/services/diagnosticoService';

export function DiagnosticoPanel() {
  const [executando, setExecutando] = useState(false);
  const [relatorio, setRelatorio] = useState<RelatorioDiagnostico | null>(null);

  async function rodar(modo: ModoDiagnostico) {
    setExecutando(true);
    try {
      const res = await executarDiagnostico(modo);
      setRelatorio(res);
    } finally {
      setExecutando(false);
    }
  }

  function baixarJson() {
    if (!relatorio) return;
    const blob = new Blob([JSON.stringify(relatorio, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diagnostico-contas-em-dia-${relatorio.modo}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Activity className="mt-0.5 h-5 w-5 text-accent" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              Central de Diagnóstico
            </h2>
            <p className="text-xs text-ink-secondary">
              Executa validações reais em banco IndexedDB isolado sem alterar seus dados
              financeiros.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={executando}
            onClick={() => void rodar('rapido')}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Rápido
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={executando}
            onClick={() => void rodar('completo')}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Completo
          </Button>
          <Button
            size="sm"
            disabled={executando}
            onClick={() => void rodar('auditoria')}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Auditoria
          </Button>
          {relatorio && (
            <Button size="sm" variant="secondary" onClick={baixarJson}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar JSON
            </Button>
          )}
        </div>
      </div>

      {relatorio && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="positive">PASS: {relatorio.resumo.pass}</Badge>
            <Badge tone={relatorio.resumo.fail > 0 ? 'danger' : 'neutral'}>
              FAIL: {relatorio.resumo.fail}
            </Badge>
            <Badge tone={relatorio.resumo.warn > 0 ? 'warning' : 'neutral'}>
              WARN: {relatorio.resumo.warn}
            </Badge>
            <Badge tone="neutral">BLOCKED: {relatorio.resumo.blocked}</Badge>
            <span className="text-ink-muted">
              Duração total: {relatorio.duracaoTotalMs} ms
            </span>
          </div>

          <ul className="divide-y divide-line-subtle rounded-control border border-line-subtle bg-surface-canvas">
            {relatorio.itens.map((item) => (
              <li key={item.id} className="space-y-1 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink-primary">
                    {item.id} — {item.descricao}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-ink-muted">{item.duracaoMs} ms</span>
                    <Badge
                      tone={
                        item.status === 'PASS'
                          ? 'positive'
                          : item.status === 'FAIL'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.status}
                    </Badge>
                  </div>
                </div>
                <p className="text-ink-secondary">Observado: {item.observado}</p>
                <p className="text-ink-muted">Evidência: {item.evidencia}</p>
                {item.erro && <p className="text-semantic-danger">Erro: {item.erro}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
