import { useRef, useState } from 'react';
import { useApp } from '@/app/useApp';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/useToast';
import { registrarAporte } from '@/data/repositories/investimentoRepository';
import { dataPadraoCompetencia } from '@/domain/finance/date';
import { reaisParaCentavos } from '@/domain/finance/money';
import type { Aporte, Investimento } from '@/domain/types/finance';

interface Props {
  investimentos: Investimento[];
  visivel?: boolean;
  onConcluido: () => void;
  onCadastrarCdb?: () => void;
  onCancelar?: () => void;
  onAlteracao?: (alterado: boolean) => void;
}

/** Usa o mesmo registro de aportes na central e na tela de investimentos. */
export function FormularioAporte({
  investimentos,
  visivel = true,
  onConcluido,
  onCadastrarCdb,
  onCancelar,
  onAlteracao,
}: Props) {
  const { competencia, configuracao } = useApp();
  const { notificar } = useToast();
  const [id, setId] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(() => dataPadraoCompetencia(competencia));
  const [origem, setOrigem] = useState<Aporte['origemRecurso']>('reserva_salario');
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);
  const destino = investimentos.find((inv) => inv.id === id) ?? investimentos[0];

  // Evita duplicação por toque repetido antes que o React desabilite o botão.
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvandoRef.current || !destino) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      await registrarAporte({
        investimentoId: destino.id,
        data,
        valorCentavos: reaisParaCentavos(valor),
        origemRecurso: origem,
      });
      notificar('Aporte registrado no patrimônio 2027.', 'success');
      onAlteracao?.(false);
      onConcluido();
    } catch (err: unknown) {
      notificar(
        err instanceof Error ? err.message : 'Não foi possível registrar o aporte.',
        'error'
      );
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  if (!visivel) return null;

  if (!destino) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink-secondary">
          Cadastre o CDB utilizado no Banco Inter antes do primeiro aporte.
        </p>
        {onCadastrarCdb && <Button onClick={onCadastrarCdb}>Cadastrar CDB</Button>}
      </div>
    );
  }

  return (
    <form onSubmit={salvar} className="space-y-3" onChange={() => onAlteracao?.(true)}>
      <p className="text-xs text-ink-secondary">
        Registre o valor aplicado no CDB. O aporte não é uma despesa nem realiza uma
        transferência bancária.
      </p>
      <Select
        label="CDB de destino"
        value={destino.id}
        onChange={(e) => setId(e.target.value)}
      >
        {investimentos.map((inv) => (
          <option key={inv.id} value={inv.id}>
            {inv.nome} ({inv.percentualCdi}% CDI)
          </option>
        ))}
      </Select>
      <Input
        label="Valor (R$)"
        required
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="0,00"
      />
      <Input
        label="Data"
        type="date"
        required
        min={destino.dataInicio}
        value={data}
        onChange={(e) => setData(e.target.value)}
      />
      <Select
        label="Origem do recurso"
        value={origem}
        onChange={(e) => setOrigem(e.target.value as Aporte['origemRecurso'])}
      >
        <option value="reserva_salario">
          Reserva do salário ({configuracao?.percentualReservaSalario ?? 10}%)
        </option>
        <option value="reserva_personal">
          Reserva de personal ({configuracao?.percentualReservaPersonal ?? 30}%)
        </option>
        <option value="extra">Aporte extra</option>
      </Select>
      <div className="flex justify-end gap-2 border-t border-line-subtle pt-3">
        {onCancelar && (
          <Button variant="secondary" disabled={salvando} onClick={onCancelar}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={salvando}>
          {salvando ? 'Salvando...' : 'Confirmar aporte'}
        </Button>
      </div>
    </form>
  );
}
