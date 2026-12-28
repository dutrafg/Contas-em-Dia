import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface ConfirmacaoModalProps {
  aberto: boolean;
  titulo: string;
  descricao: string;
  rotuloConfirmar?: string;
  rotuloCancelar?: string;
  variante?: 'danger' | 'primary';
  carregando?: boolean;
  onConfirmar: () => void | Promise<void>;
  onCancelar: () => void;
}

export function ConfirmacaoModal({
  aberto,
  titulo,
  descricao,
  rotuloConfirmar = 'Confirmar',
  rotuloCancelar = 'Cancelar',
  variante = 'danger',
  carregando = false,
  onConfirmar,
  onCancelar,
}: ConfirmacaoModalProps) {
  return (
    <Modal aberto={aberto} titulo={titulo} onFechar={onCancelar} tamanho="sm">
      <p className="text-sm text-ink-secondary">{descricao}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={carregando}>
          {rotuloCancelar}
        </Button>
        <Button
          variant={variante}
          onClick={() => void onConfirmar()}
          disabled={carregando}
        >
          {carregando ? 'Processando...' : rotuloConfirmar}
        </Button>
      </div>
    </Modal>
  );
}
