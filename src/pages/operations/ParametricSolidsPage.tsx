import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { ParametricSolidsStudio } from '../../features/tools/parametric-solids/ParametricSolidsStudio';

export function ParametricSolidsPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="HERRAMIENTAS · MODELADO 3D"
        title="Sólidos paramétricos"
        description="Edita formas 2D y 3D con medidas paramétricas, transformaciones, snap entre piezas y operaciones de unión, resta, intersección y soldadura."
        action={<Link to="/operaciones/herramientas/solidos-3d" className="button button-outline"><ArrowLeft size={15} /> Editor 3D</Link>}
      />
      <ParametricSolidsStudio />
    </AppFrame>
  );
}

