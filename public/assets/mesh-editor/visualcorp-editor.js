(() => {
  const translations = new Map(Object.entries({
    'File': 'Archivo', 'Actions': 'Acciones', 'Tools': 'Herramientas', 'View': 'Paneles',
    'File Operations': 'Operaciones de archivo', 'Actions Menu': 'Menú de acciones',
    'Tools Menu': 'Menú de herramientas', 'View Menu': 'Distribución de paneles',
    'Open...': 'Abrir…', 'Import...': 'Importar…', 'Export...': 'Exportar…',
    'Save Scene': 'Guardar escena', 'Export 3D Model': 'Exportar modelo 3D',
    'Center Selection': 'Centrar selección', 'Center Pivot': 'Centrar pivote',
    'Separate Loose Parts': 'Separar piezas sueltas', 'Merge Meshes': 'Combinar mallas',
    'Group Meshes': 'Agrupar mallas', 'Ungroup': 'Desagrupar', 'Copy': 'Copiar',
    'Paste': 'Pegar', 'Duplicate': 'Duplicar', 'Delete Selected': 'Eliminar selección',
    'Layout Mode': 'Distribución', 'Float': 'Flotante', 'Stack': 'Columna', 'Dock': 'Barra',
    'Fullscreen': 'Pantalla completa', 'Enter fullscreen mode': 'Entrar en pantalla completa',
    'Exit fullscreen mode': 'Salir de pantalla completa',
    'Undo': 'Deshacer', 'Redo': 'Rehacer', 'Undo (Cmd+Z / Ctrl+Z)': 'Deshacer (Cmd+Z / Ctrl+Z)',
    'Redo (Cmd+Shift+Z / Ctrl+Y)': 'Rehacer (Cmd+Mayús+Z / Ctrl+Y)',
    'Move (Key: M)': 'Mover (M)', 'Rotate (Key: E)': 'Girar (E)',
    'Scale (Key: R)': 'Escalar (R)', 'Bounds (Key: B)': 'Caja de transformación (B)',
    'Settings': 'Configuración', 'Help': 'Ayuda', 'Help Assistant & Guided Tour': 'Ayuda y recorrido',
    'Close': 'Cerrar', 'Minimize': 'Minimizar', 'Restore': 'Restaurar', 'Cancel': 'Cancelar',
    'About Mesh Editor': 'Acerca del editor 3D', 'Author': 'Autor', 'License': 'Licencia',
    'Loading': 'Cargando', 'Ready': 'Listo', 'Loading tools...': 'Cargando herramientas…',
    'Initializing 3D Workspace & Tools...': 'Preparando el espacio 3D…',
    'Application startup progress': 'Progreso del arranque',
    'Ready. Drag a 3D file here or click "Open".': 'Arrastra un archivo 3D aquí o pulsa Abrir.',
    'Left Click': 'Clic izquierdo', 'Select / Gizmo': 'Seleccionar / transformar',
    'Right Click': 'Clic derecho', 'Orbit Camera': 'Girar cámara', 'Fly Camera': 'Desplazar cámara',
    'Selected:': 'Selección:', 'Meshes:': 'Mallas:', 'Polygons:': 'Polígonos:', 'None': 'Ninguno',
    'Scene Objects': 'Objetos de la escena', 'Filter objects...': 'Filtrar objetos…',
    'No objects in the scene. Click "File > Open" or "Tools > Create".': 'Abre un archivo 3D o crea una malla desde Herramientas.',
    'Active Tools Dock': 'Barra de herramientas activas', 'Minimize dock to drawer': 'Contraer barra de herramientas',
    'Create Mesh': 'Crear malla', 'Mesh Properties': 'Propiedades de malla',
    'Scene & Environment': 'Escena y entorno', 'Material & Texture': 'Material y textura',
    'Constructive Solid Geometry': 'Operaciones booleanas', 'Facet & Vertex Editor': 'Caras y vértices',
    'Figure Sculpt & Retopo': 'Esculpir y retopología', 'Voxel Painter': 'Pintura de vóxeles',
    'Path Extrusion': 'Extrusión por trayectoria', 'UV Unwrap & Texel Density': 'Desplegado UV y densidad',
    'Normal & AO Baker': 'Generar mapas normales y AO', 'Texture Optimizer': 'Optimizar texturas',
    '3D Texture Painter': 'Pintura de texturas 3D', 'Compress Model': 'Comprimir modelo',
    'Animation Player': 'Reproducir animación', 'Rigging & Weight Paint': 'Esqueleto y pesos',
    'AI Texture Generator': 'Generador de texturas con IA', 'AI Mesh Agent': 'Asistente de mallas con IA',
    '3D Text': 'Texto 3D', 'Decal Painter': 'Pintar calcomanías', 'Heightmap Terrain': 'Terreno por mapa de altura',
    'Gaussian Splatting': 'Gaussiano 3D', 'Node Graph (NGE / NME)': 'Grafo de nodos (NGE / NME)',
    'Shape': 'Forma', 'Name': 'Nombre', 'Dimensions': 'Dimensiones', 'Size': 'Tamaño',
    'Width (X)': 'Ancho (X)', 'Height (Y)': 'Alto (Y)', 'Depth (Z)': 'Fondo (Z)',
    'Diameter': 'Diámetro', 'Thickness / Tube': 'Grosor / tubo', 'Segments': 'Segmentos',
    'Subdivisions': 'Subdivisiones', 'Color': 'Color', 'Roughness': 'Rugosidad', 'Metallic': 'Metálico',
    'Spawn at Origin': 'Crear en el origen', 'Pick & Place in 3D': 'Colocar en el espacio 3D',
    'Box': 'Caja', 'Sphere': 'Esfera', 'Cylinder': 'Cilindro', 'Cone': 'Cono',
    'Plane': 'Plano', 'Disc': 'Disco', 'Torus': 'Toro', 'Capsule': 'Cápsula', 'Tube': 'Tubo',
    'Transform': 'Transformación', 'Visible': 'Visible', 'Mesh Tools': 'Herramientas de malla',
    'Snap to Ground': 'Colocar en el suelo', 'Center to Origin': 'Centrar en el origen',
    'Position': 'Posición', 'Rotation': 'Rotación', 'Scale': 'Escala',
    'Scale X': 'Escala X', 'Scale Y': 'Escala Y', 'Scale Z': 'Escala Z',
    'Filename': 'Nombre del archivo', 'Format': 'Formato', 'Scope': 'Alcance', 'Export': 'Exportar',
    'Export selected objects only': 'Exportar solo los objetos seleccionados',
    'All visible meshes will be exported': 'Se exportarán todas las mallas visibles',
    'Recommended': 'Recomendado',
    'Binary glTF 2.0 with embedded geometry, materials & textures': 'glTF 2.0 binario con geometría, materiales y texturas integrados',
    'Standard glTF JSON scene description with external or embedded buffers': 'Escena glTF en JSON con datos externos o integrados',
    'Universal polygon geometry format for 3D modeling & DCC suites': 'Formato de geometría poligonal para modelado 3D',
    'Stereolithography triangulated surface mesh for slicing & 3D printing': 'Malla triangulada para laminado e impresión 3D',
    'Mesh Editor Help Assistant': 'Ayuda del editor 3D', 'Close Help Assistant': 'Cerrar ayuda',
    'Got it!': 'Entendido', 'Guided Tour': 'Recorrido guiado', 'Welcome to Mesh Editor': 'Bienvenido al editor 3D',
    'Show Help Assistant again on next visit': 'Mostrar la ayuda en la próxima visita',
  }));
  const panelLabels = {
    // Menú y propiedades de la escena
    'Generic': 'General', 'Materials': 'Materiales', 'Creation': 'Creación',
    'Optimization': 'Optimización', 'Characters': 'Personajes',
    'Initial Material': 'Material inicial', 'Polyhedron Type': 'Tipo de poliedro',
    'Background': 'Fondo', 'Ambient Light': 'Luz ambiental', 'Sun Light': 'Luz solar',
    'Help & Tool Guide': 'Ayuda de la herramienta',
    // Caras, vértices y materiales por cara
    'Face Selection Mode (Quads & Triangles)': 'Seleccionar caras (cuadriláteros y triángulos)',
    'Vertex Selection & Translation Mode': 'Seleccionar y mover vértices',
    'Toggle 3D mesh picking': 'Activar o desactivar la selección en 3D',
    'Face': 'Cara', 'Vertex': 'Vértice', 'Pick: ON': 'Selección activa', 'Pick: OFF': 'Selección inactiva',
    'No face picked': 'Ninguna cara seleccionada', 'No vertex picked': 'Ningún vértice seleccionado',
    'Active material on selected facet': 'Material activo en la cara seleccionada',
    'Target only the picked triangle instead of pairing coplanar triangles into a quad': 'Seleccionar solo el triángulo en lugar de unir dos coplanares',
    'Single Tri': 'Solo triángulo', 'Shift+A': 'Mayús+A', 'Shift+E': 'Mayús+E', 'Shift+S': 'Mayús+S', 'Distance': 'Distancia', 'Inset': 'Inserción', 'Thickness': 'Grosor',
    'Mesh Edit': 'Editar malla', 'Extrude': 'Extruir', 'Extrude Face': 'Extruir cara',
    'Extrude selected face along normal': 'Extruir la cara seleccionada en la dirección normal',
    'Pull new shape from selected faces or edges.': 'Crea volumen a partir de las caras o aristas seleccionadas.',
    'Create inset region on selected face': 'Insertar una región en la cara seleccionada',
    'Create an inset region on selected faces.': 'Crea una región interior en las caras seleccionadas.',
    'Arc': 'Arco', 'Round selected face into segmented arch': 'Redondear la cara seleccionada en un arco segmentado',
    'Round a selected face into a segmented arch.': 'Redondea la cara seleccionada en un arco segmentado.',
    'Knife': 'Cuchilla', 'Place and adjust knife points on selected face': 'Colocar y ajustar puntos de corte en la cara seleccionada',
    'Place and adjust knife points on the selected face.': 'Coloca y ajusta puntos de corte en la cara seleccionada.',
    'Loop Cut': 'Corte en bucle', 'Cut a quad strip through adjacent faces': 'Cortar una franja de cuadriláteros por las caras adyacentes',
    'Cut a quad strip through selected edges or adjacent faces.': 'Corta una franja por las aristas seleccionadas o las caras adyacentes.',
    'Bevel': 'Biselar', 'Chamfer selected objects, edges, or faces': 'Biselar objetos, aristas o caras seleccionados',
    'Chamfer selected objects, edges, or faces.': 'Bisela los objetos, aristas o caras seleccionados.',
    'Solidify': 'Dar grosor', 'Add thickness to selected faces or mesh': 'Dar grosor a las caras seleccionadas o a la malla',
    'Add thickness to selected faces.': 'Da grosor a las caras seleccionadas.',
    'Array': 'Matriz de copias', 'Create offset copies of selected objects or faces': 'Crear copias desplazadas de los objetos o caras seleccionados',
    'Create offset or radial copies of selected objects or faces.': 'Crea copias desplazadas o radiales de la selección.',
    'Cut Through': 'Perforar', 'Turn selected cut face into through-opening': 'Convertir la cara cortada en una abertura pasante',
    'Turn the selected cut face into a through-opening.': 'Convierte la cara cortada en una abertura pasante.',
    'Relax': 'Relajar', 'Evenly relax selected vertices while preserving boundary': 'Redistribuir los vértices sin alterar el contorno',
    'Evenly relax selected vertices while preserving the outer boundary.': 'Redistribuye los vértices sin alterar el contorno.',
    'Subdivide': 'Subdividir', 'Split selected objects or faces into smaller editable faces': 'Dividir la selección en caras editables más pequeñas',
    'Split selected objects or faces into smaller editable faces.': 'Divide la selección en caras editables más pequeñas.',
    'Sub-D': 'Subdivisión suave', 'Choose smooth subdivision preview levels': 'Elegir el nivel de previsualización de la subdivisión',
    'Choose smooth subdivision preview levels.': 'Elige el nivel de previsualización de la subdivisión.',
    'Invert Normal': 'Invertir normal', 'Reverse polygon winding order': 'Invertir el orden de los vértices del polígono',
    'Reverse polygon winding order.': 'Invierte el orden de los vértices del polígono.',
    'Delete Face': 'Eliminar cara', 'Delete selected face geometry': 'Eliminar la geometría de la cara seleccionada',
    'Delete selected face geometry.': 'Elimina la geometría de la cara seleccionada.',
    'Facet UV Coordinates': 'Coordenadas UV de la cara', 'No face': 'Sin cara',
    'Fit 0..1': 'Ajustar a 0–1', 'Planar': 'Proyección plana', 'Rot 90°': 'Girar 90°',
    'Flip U': 'Invertir U', 'Flip V': 'Invertir V', 'UV Region': 'Región UV', 'Apply Rect': 'Aplicar región',
    'Corner UVs': 'UV de las esquinas', 'Apply Corners': 'Aplicar esquinas',
    'Pick a face to inspect corner UVs.': 'Selecciona una cara para ver las UV de sus esquinas.',
    'Atlas Tile': 'Tesela del atlas', 'With Material': 'Con material',
    'Facet Material & Texture': 'Material y textura de la cara',
    'Assign Scene Material': 'Asignar material de la escena', 'Assign': 'Asignar',
    'New Color Material': 'Nuevo material de color', 'Material name (optional)': 'Nombre del material (opcional)',
    'Apply': 'Aplicar', 'Facet Texture': 'Textura de la cara', 'Upload Texture for Facet...': 'Cargar textura para la cara…',
    '(No editable materials)': '(Sin materiales editables)', '(No scene textures)': '(Sin texturas en la escena)',
    '(No texture atlas loaded)': '(Sin atlas de texturas)', 'Quad (4 corners)': 'Cuadrilátero (4 esquinas)',
    'Tri (3 corners)': 'Triángulo (3 esquinas)',
    'Isolate facet vertices and project UVs into [0..1]': 'Aislar los vértices de la cara y proyectar UV en el intervalo de 0 a 1',
    'Project world-space planar UVs onto facet': 'Proyectar las UV planas del espacio global sobre la cara',
    'Rotate facet UVs by 90 degrees': 'Girar las UV de la cara 90 grados',
    'Flip U coordinates horizontally': 'Invertir las coordenadas U horizontalmente',
    'Flip V coordinates vertically': 'Invertir las coordenadas V verticalmente',
    'Remap facet UVs into specified [uMin..uMax, vMin..vMax] rectangle': 'Reasignar las UV de la cara al rectángulo indicado',
    'Apply edited corner UV coordinates': 'Aplicar las coordenadas UV editadas de las esquinas',
    'Also assign the atlas material exclusively to this facet': 'Asignar también el material del atlas solo a esta cara',
    'Assign selected scene material to picked facet': 'Asignar a la cara el material seleccionado de la escena',
    'Albedo color for new facet material': 'Color de albedo del nuevo material de la cara',
    'Create and assign new PBR color material to picked facet': 'Crear y asignar un material PBR de color a la cara',
    'Apply selected scene texture to picked facet': 'Aplicar a la cara la textura seleccionada de la escena',
    'Upload an image texture exclusively for the picked facet': 'Cargar una textura de imagen solo para esta cara',
    // Booleanas y bisel
    'Use a tool mesh (created or selected) to carve, merge, or bevel non-destructively!': 'Usa una malla herramienta para recortar, unir o biselar de forma no destructiva.',
    'Target & Tool Meshes': 'Malla objetivo y herramienta', 'Target Mesh': 'Malla objetivo',
    'Set Target (Selected)': 'Usar la selección como objetivo', 'Tool / Cutter': 'Herramienta de corte',
    'Set Tool (Selected)': 'Usar la selección como herramienta', 'Swap Target & Tool': 'Intercambiar objetivo y herramienta',
    'Keep Tool Mesh': 'Conservar la malla herramienta', 'Quick Sculpt Cutters': 'Cortadores rápidos',
    'Add Box Cutter': 'Añadir cortador de caja', 'Add Cylinder Cutter': 'Añadir cortador cilíndrico',
    'Add Sphere Cutter': 'Añadir cortador esférico', 'Boolean Operations': 'Operaciones booleanas',
    'Subtract / Cut Out (A - B)': 'Restar (A − B)', 'Union / Fuse (A + B)': 'Unir (A + B)',
    'Intersect (A ∩ B)': 'Intersectar (A ∩ B)', 'Enable Face Pick': 'Activar selección de caras',
    'Non-Destructive Bevel Modifier': 'Modificador de bisel no destructivo',
    'Keep underlying base mesh snapshot so bevels and boolean cuts can be adjusted or reverted non-destructively': 'Conservar la malla base para ajustar o revertir biseles y cortes booleanos',
    'Non-Destructive Mode': 'Modo no destructivo', 'Active': 'Activo', 'Inactive': 'Inactivo',
    'Bevel Width (Radius)': 'Ancho del bisel (radio)', 'Edge Angle': 'Ángulo de la arista',
    '1 Segment (Chamfer)': '1 segmento (chaflán)', '2 Segments (Smooth Fillet)': '2 segmentos (redondeo suave)',
    '3 Segments (Rounded Fillet)': '3 segmentos (redondeo)', '4 Segments (Ultra Smooth)': '4 segmentos (redondeo fino)',
    'Minimum crease angle in degrees to bevel': 'Ángulo mínimo de arista en grados para aplicar el bisel',
    'Apply or update non-destructive bevel modifier on selected mesh': 'Aplicar o actualizar el bisel no destructivo de la malla seleccionada',
    'Apply Bevel': 'Aplicar bisel', 'Revert Base': 'Restaurar malla base',
    'Restore original un-beveled base mesh non-destructively': 'Restaurar la malla base original sin bisel',
    // Desplegado UV
    'Smart Seam Marking': 'Marcado inteligente de costuras', 'Seam Angle Threshold': 'Ángulo mínimo para marcar costuras',
    'Auto Seams': 'Costuras automáticas', 'Clear Seams': 'Borrar costuras',
    'Automatically detect and mark UV seams along sharp edges and cylindrical loops': 'Detectar y marcar costuras UV en aristas pronunciadas y bucles cilíndricos',
    'Clear all marked UV seams on the active mesh': 'Borrar todas las costuras UV marcadas de la malla activa',
    'Click edges directly on the 3D model in the viewport to toggle UV cut seams': 'Haz clic en las aristas del modelo 3D para marcar o quitar costuras UV',
    'Click 3D Edges to Mark Seams': 'Marcar costuras en las aristas 3D',
    'Unwrap & Island Packing': 'Desplegado y empaquetado UV', 'Method': 'Método',
    'Smart Seams + LSCM Relax': 'Costuras inteligentes + relajación LSCM',
    'Angle-Based Projection': 'Proyección según ángulos', 'Cylindrical Character Wrap': 'Proyección cilíndrica para personajes',
    'Island Padding': 'Margen entre islas', '2 px (Tight)': '2 px (estrecho)',
    '6 px (Standard Mipmap Safe)': '6 px (estándar para mipmaps)', '12 px (Wide Margin)': '12 px (margen amplio)',
    '16 px (Bake Safe)': '16 px (para horneado)', '90° Optimal Island Rotation': 'Rotar islas 90° cuando convenga',
    'UV Checker': 'Cuadrícula UV', 'Unwrap Mesh': 'Desplegar malla', 'Pack Islands': 'Empaquetar islas',
    'Unwrap mesh along seams and pack UV islands': 'Desplegar la malla por las costuras y empaquetar las islas UV',
    'Re-pack existing UV islands to maximize UV space without overlap': 'Reorganizar las islas UV para aprovechar el espacio sin solaparlas',
    'Texel Density (px/m)': 'Densidad de téxeles (px/m)', 'Map Size': 'Tamaño del mapa',
    'Target px/m': 'Objetivo en px/m', 'Equalize': 'Igualar',
    'Normalize all UV islands to the exact target Texel Density (px/m)': 'Igualar todas las islas UV a la densidad objetivo',
    '2D UV Layout [0, 1]': 'Distribución UV 2D [0, 1]', 'UV Islands / Seams:': 'Islas UV / costuras:',
    'Texel Density:': 'Densidad de téxeles:', '3D Surface Area:': 'Área de superficie 3D:',
    'Please select a 3D mesh to mark UV seams.': 'Selecciona una malla 3D para marcar costuras UV.',
    'Please select a 3D mesh to pack UV islands.': 'Selecciona una malla 3D para empaquetar sus islas UV.',
  };
  for (const [english, spanish] of Object.entries(panelLabels)) translations.set(english, spanish);

  // These patterns match generated UI messages while retaining model names and measurements.
  const generatedMessages = [
    [/^(Quad|Face|Vertex) #(\d+) selected$/, (_, kind, index) => {
      const names = { Quad: 'Cuadrilátero', Face: 'Cara', Vertex: 'Vértice' };
      return `${names[kind]} #${index} en selección`;
    }],
    [/^Slot (\d+\/\d+)(?: \((Multi|Single)\))?$/, (_, count, kind) =>
      `Ranura ${count}${kind === 'Multi' ? ' (múltiple)' : kind === 'Single' ? ' (única)' : ''}`],
    [/^Coverage: ([\d.,]+)%$/, 'Cobertura: $1%'],
    [/^(\d+) islands? \/ (\d+) seams?$/, '$1 islas / $2 costuras'],
    [/^Active material: (.+)$/, 'Material activo: $1'],
    [/^Corner (\d+) ([UV])$/, 'Esquina $1 $2'],
    [/^Cleared UV seams on "(.+)"\.$/, 'Se borraron las costuras UV de «$1».'],
    [/^Packed (\d+) UV islands \(([\d.,]+)% UV space utilization\)\.$/, 'Se empaquetaron $1 islas UV ($2 % del espacio UV).'],
    [/^Unwrapped "(.+)" into (\d+) UV islands \(([\d.,]+) px\/m, ([\d.,]+)% coverage\)\.$/, 'Se desplegó «$1» en $2 islas UV ($3 px/m, $4 % de cobertura).'],
  ];

  const attributes = ['aria-label', 'title', 'placeholder', 'data-tippy-content'];
  const skip = 'script, style, svg, textarea, [contenteditable], .outliner-item-name, #statsSelection';
  function translate(value) {
    const trimmed = value.trim().replace(/\s+/g, ' ');
    if (translations.has(trimmed)) return translations.get(trimmed);
    for (const [pattern, replacement] of generatedMessages) {
      if (pattern.test(trimmed)) return trimmed.replace(pattern, replacement);
    }
    const toggle = /^(.+) (enabled|disabled)\.$/.exec(trimmed);
    const tool = toggle && translations.get(toggle[1]);
    if (tool) return `${tool} · ${toggle[2] === 'enabled' ? 'Activado' : 'Desactivado'}`;
  }

  function localizeElement(element) {
    if (element.closest(skip)) return;
    for (const attribute of attributes) {
      const value = element.getAttribute(attribute);
      const label = value && translate(value);
      if (label && value !== label) element.setAttribute(attribute, label);
    }
  }

  function localizeText(node) {
    const parent = node.parentElement;
    if (!parent) return;
    if (parent.id === 'statsSelection') {
      const service = parent.closest('mesh-editor')?.service;
      if (node.data.trim() === 'None' && service && !service.selectedMesh && !service.selectedNodes.length) {
        node.data = 'Ninguno';
      }
      return;
    }
    if (parent.closest(skip)) return;
    const value = node.data;
    const label = translate(value);
    if (!label || value.trim() === label) return;
    const option = parent.closest('option');
    if (option?.closest('#facetUVAtlasSelect, #facetMaterialSelect, #facetEmbeddedTexSelect') && !value.trim().startsWith('(No ')) return;
    if (option && !option.hasAttribute('value')) option.setAttribute('value', option.value);
    node.data = value.replace(value.trim(), label);
  }

  function localizeTree(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      localizeText(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.closest(skip)) return;
    localizeElement(node);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const item = walker.currentNode;
      if (item.nodeType === Node.TEXT_NODE) localizeText(item);
      else localizeElement(item);
    }
  }

  function brandImage(src, className, alt) {
    const image = document.createElement('img');
    image.src = src;
    image.className = className;
    image.alt = alt;
    return image;
  }

  window.customizeVisualCorpEditor = (editor) => {
    document.body.classList.add('vc-modeling');
    editor.service.highlightLayer.isEnabled = false;
    editor.service.setGridLineColor('#747084');
    editor.service.setClearColor('#171720');

    for (const selector of ['#btnToolbarAbout', '.about-app-icon']) {
      editor.querySelector(selector)?.replaceChildren(
        brandImage('/brand/visualcorp-symbol.png', 'vc-editor-symbol', 'Visual Corp'),
      );
    }
    const startupTitle = editor.querySelector('#appStartupLoader .me-loader-title');
    startupTitle?.replaceChildren(
      brandImage('/brand/visualcorp-wordmark-white-original.png', 'vc-startup-wordmark', 'Visual Corp'),
    );

    localizeTree(editor);
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'characterData') localizeText(change.target);
        else if (change.type === 'attributes') localizeElement(change.target);
        else for (const node of change.addedNodes) localizeTree(node);
      }
    });
    observer.observe(editor, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes,
    });
    window.addEventListener('pagehide', (event) => {
      if (!event.persisted) observer.disconnect();
    });
  };
})();
