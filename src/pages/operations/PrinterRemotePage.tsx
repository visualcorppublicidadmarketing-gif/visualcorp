import { ArrowLeft, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { PrinterFleetWorkspace } from './PrinterFleetWorkspace';

export function PrinterRemotePage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · TALLER"
        title="Control de impresión"
        description="Administra impresoras, puentes Windows v2.3.2, celulares, Modo TV de taller, mermas, rollos y diagnóstico de PCs por sucursal."
        action={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link to="/admin/aplicaciones" className="button button-outline">
              <Download size={15} aria-hidden="true" /> Descargar app Windows
            </Link>
            <Link to="/operaciones/herramientas" className="button button-outline">
              <ArrowLeft size={15} aria-hidden="true" /> Herramientas
            </Link>
          </div>
        }
      />
      <PrinterFleetWorkspace />
    </AppFrame>
  );
}
