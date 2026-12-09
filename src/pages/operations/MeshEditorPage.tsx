import { AppFrame, PageHeading } from '../../app/layout';
import { MeshEditor } from '../../features/tools/mesh-editor/MeshEditor';

export function MeshEditorPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="MODELADO 3D"
        title="Editor 3D"
        description="Modela, alinea y exporta piezas en un mismo espacio."
      />
      <MeshEditor />
    </AppFrame>
  );
}
