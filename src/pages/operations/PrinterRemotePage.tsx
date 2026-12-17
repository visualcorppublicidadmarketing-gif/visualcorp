import { ArrowLeft, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { PrinterFleetWorkspace } from './PrinterFleetWorkspace';

export function PrinterRemotePage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="VISUAL CORP CONTROL · TALLER Y FLOTA"
        title="Control de impresoras"
        description="Supervisa la cola de artes, los equipos y la conexión de cada sucursal."
        action={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <Link to="/admin/aplicaciones" className="button button-outline">
              <Download size={15} aria-hidden="true" /> Apps descargables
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
