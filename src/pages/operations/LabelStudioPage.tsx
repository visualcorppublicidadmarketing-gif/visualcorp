import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { LabelStudio } from '../../features/tools/label-studio/LabelStudio';

export function LabelStudioPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · ETIQUETAS Y SIGNMASTER"
        title="Calculadora de etiquetas y planchas"
        description="Calcula rendimiento en planchas estándar o personalizadas (100×100, 115×100 cm, etc.), previsualiza el trazo de corte SignMaster y exporta SVG CutContour."
        action={
          <Link to="/operaciones/herramientas" className="button button-outline">
            <ArrowLeft size={15} /> Herramientas
          </Link>
        }
      />
      <LabelStudio mode="internal" quotePath="/operaciones/cotizador" />
    </AppFrame>
  );
}
