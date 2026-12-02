import './mesh-editor.css';

type MeshEditorProps =
  | { mode?: 'editor'; modelUrl?: string; title?: string }
  | { mode: 'viewer'; modelUrl: string; title?: string };

export function MeshEditor({ mode = 'editor', modelUrl, title }: MeshEditorProps) {
  const params = new URLSearchParams({ mode });
  if (modelUrl) params.set('model', modelUrl);
  return (
    <iframe
      key={params.toString()}
      className={`vc-mesh-editor vc-mesh-editor--${mode}`}
      title={title ?? (mode === 'viewer' ? 'Visor 3D' : 'Editor 3D')}
      src={`/assets/mesh-editor/index.html#${params}`}
      loading={mode === 'viewer' ? 'lazy' : 'eager'}
      referrerPolicy="no-referrer"
      allowFullScreen
    />
  );
}
