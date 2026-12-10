import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { BackgroundRemoverStudio } from '../../features/tools/bg-remover/BackgroundRemoverStudio';

export function BackgroundRemoverPage() {
  const navigate = useNavigate();

  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · PREPARACIÓN DE ARTES"
        title="Conversor PNG y quitafondos IA por lote"
        description="Convierte JPG o WebP a PNG transparente con IA en tu navegador, limpia halos y descarga archivos individuales o en ZIP."
        action={
          <Link to="/operaciones/herramientas" className="button button-outline">
            <ArrowLeft size={15} /> Herramientas
          </Link>
        }
      />
      <BackgroundRemoverStudio
        variant="internal"
        onSendToLabelStudio={() => navigate('/operaciones/herramientas/etiquetas')}
      />
    </AppFrame>
  );
}
