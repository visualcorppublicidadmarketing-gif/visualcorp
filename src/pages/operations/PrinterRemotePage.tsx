import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { PrinterFleetWorkspace } from './PrinterFleetWorkspace';

export function PrinterRemotePage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · TALLER"
        title="Control de impresión"
        description="Administra impresoras, puentes Windows, celulares, programas y triggers por sucursal."
        action={
          <Link to="/operaciones/herramientas" className="button button-outline">
            <ArrowLeft size={15} aria-hidden="true" /> Herramientas
          </Link>
        }
      />
      <PrinterFleetWorkspace />
    </AppFrame>
  );
}
