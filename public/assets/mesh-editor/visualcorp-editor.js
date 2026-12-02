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
  const attributes = ['aria-label', 'title', 'placeholder', 'data-tippy-content'];
  const skip = 'script, style, svg, textarea, [contenteditable], .outliner-item-name, #statsSelection';
  const translate = (value) => translations.get(value.trim());

  function localizeElement(element) {
    if (element.closest(skip)) return;
    for (const attribute of attributes) {
      const value = element.getAttribute(attribute);
      const label = value && translate(value);
      if (label && value !== label) element.setAttribute(attribute, label);
    }
  }

  function localizeText(node) {
    if (!node.parentElement || node.parentElement.closest(skip)) return;
    const value = node.data;
    const label = translate(value);
    if (!label || value.trim() === label) return;
    const option = node.parentElement.closest('option');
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
