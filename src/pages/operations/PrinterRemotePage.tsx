import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { PrinterFleetWorkspace } from './PrinterFleetWorkspace';

export function PrinterRemotePage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="VISUAL CORP CONTROL · TALLER Y FLOTA"
        title="Control"
        description="Centro de control en vivo para impresoras, cola de artes WebP, PCs puente Windows, celulares, red y operación por sucursal."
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
