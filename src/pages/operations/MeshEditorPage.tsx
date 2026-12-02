import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import { MeshEditor } from '../../features/tools/mesh-editor/MeshEditor';

export function MeshEditorPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="MODELADO 3D"
        title="Editor 3D"
        description="Crea, edita y exporta modelos con Mesh Editor."
        action={<Link to="/operaciones/herramientas/solidos-3d/parametrico" className="button button-outline">Sólidos paramétricos</Link>}
      />
      <MeshEditor />
    </AppFrame>
  );
}
