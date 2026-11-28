# Editor paramétrico de formas 2D y 3D

La herramienta conserva cada pieza como parámetros editables y usa Three.js para generar su malla de vista previa.

## Catálogo

- **2D:** rectángulo, círculo, elipse, polígono regular, estrella, anillo y polígono personalizado de 3 a 64 vértices.
- **3D:** caja, esfera, cilindro, cono, prisma regular, pirámide, toro, cápsula y los sólidos platónicos tetraedro, octaedro, dodecaedro e icosaedro.
- Los perfiles 2D pueden permanecer planos o extruirse en profundidad para convertirse en volúmenes editables.
- Las formas tienen parámetros propios; cada pieza conserva posición, rotación y escala independiente en X, Y y Z.

## Edición en el visor

`TransformControls` ofrece modos mover/rotar/escalar con teclado G/R/S, ejes visibles, coordenadas locales o globales y ajuste configurable. Los cambios de una operación de arrastre se guardan como una sola acción en el historial.

La pieza seleccionada muestra cotas X/Y/Z proyectadas desde su caja envolvente local a un SVG superpuesto; por eso las líneas y etiquetas permanecen legibles cuando cambia la cámara. Los cuadros de los extremos redimensionan la geometría y su parámetro asociado, y se pueden operar con teclado. En perfiles planos solo se muestran las cotas con extensión distinta de cero. En formas radiales, cambiar un eje conserva la sección circular/radial; en perfiles personalizados el eje arrastrado se ajusta de manera independiente.

## Archivos y compatibilidad

Los proyectos nuevos se guardan en `.vcparam.json`, payload `visualcorp.parametric-solids` v2. Al leer V1 se conservan tipo, parámetros y transformación previos; se añaden factores de escala `1×`. El borrador local migra de la clave v1 a v2 sin borrar la fuente anterior.

El preview booleano de suma/vaciado sigue siendo experimental y no produce sólidos CAD certificados, STEP, STL ni planos de fabricación.

## Referencias de implementación

- Three.js r0.187 declarado por el proyecto; geometrías y controles vienen de la dependencia ya instalada.
- [TransformControls](https://threejs.org/docs/pages/TransformControls.html), [ShapeGeometry](https://threejs.org/docs/pages/ShapeGeometry.html) y [ExtrudeGeometry](https://threejs.org/docs/pages/ExtrudeGeometry.html).
- [Vector3.project](https://threejs.org/docs/pages/Vector3.html) convierte los puntos del mundo a NDC para proyectar las cotas sobre la capa SVG.
- Referencia visual indicada por el usuario: [Math Figures — Composite 3D Shape](https://mathfigures.com/composite-3d-shape). Se retoma el patrón de piezas paramétricas y vista de composición, sin copiar su implementación.
- Catálogos revisados: Magic UI (sin control de modelado ni overlay de cotas pertinente; la búsqueda específica devolvió partículas/efectos decorativos), shadcn (sin registros configurados en `components.json`) y HeroUI v3 (NumberField, Slider, Toolbar y ToggleButtonGroup revisados para el inspector anterior; su lista no incluye una solución de proyección/handles geométricos). Se conserva el SVG accesible hecho para esta interacción y no se añaden paquetes.
