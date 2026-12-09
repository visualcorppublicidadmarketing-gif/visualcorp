import { Link } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { AppFrame, PageHeading } from '../../app/layout';
import { AppsDownloadCenter } from '../../features/tools/printer-remote/AppsDownloadCenter';

export function AppsDownloadPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="APLICACIONES INSTALABLES"
        title="Apps para Windows y Celular"
        description="Descarga e instala Visual Corp LETOP Bridge en la PC de impresión y conecta el celular del impresor."
        action={
          <Link to="/operaciones/herramientas/control-impresora" className="button button-dark">
            <Radio size={15} aria-hidden="true" />
            Abrir control remoto
          </Link>
        }
      />
      <AppsDownloadCenter />
    </AppFrame>
  );
}
