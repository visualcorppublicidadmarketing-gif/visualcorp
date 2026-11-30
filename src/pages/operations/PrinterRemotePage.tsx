import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { PrinterRemoteControl } from '../../features/tools/printer-remote/PrinterRemoteControl';

export function PrinterRemotePage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · TALLER"
        title="Control remoto de impresora (LETOP)"
        description="Controla Play, Pausa/Continuar y Cancelar en la impresora Galaxy desde el celular."
        action={
          <Link to="/operaciones/herramientas" className="button button-outline">
            <ArrowLeft size={15} aria-hidden="true" /> Herramientas
          </Link>
        }
      />
      <PrinterRemoteControl mode="operations" />
    </AppFrame>
  );
}
