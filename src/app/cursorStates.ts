export const cursorLabels = {
  link: 'Visual Corp',
  image: 'Ver Imagen',
  video: 'Ver Video',
  download: 'Descargar',
  copy: 'Copiar',
  edit: 'Editar',
  expand: 'Ampliar',
  external: 'Nueva pestaña',
  save: 'Guardar',
  duplicate: 'Duplicar',
  delete: 'Eliminar',
} as const;

export type CursorLabelMode = keyof typeof cursorLabels;
export type CursorMode = CursorLabelMode | 'action' | 'idle';

export const cursorIntents: ReadonlySet<string> = new Set(Object.keys(cursorLabels));
