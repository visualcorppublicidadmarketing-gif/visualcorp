# Editor paramétrico de formas 2D y 3D

La herramienta conserva cada pieza como parámetros editables y usa Three.js para generar su malla de vista previa.

## Catálogo

- **2D:** rectángulo, círculo, elipse, polígono regular, estrella, anillo y polígono personalizado de 3 a 64 vértices.
- **3D:** caja, esfera, cilindro, cono, prisma regular, pirámide, toro, cápsula y los sólidos platónicos tetraedro, octaedro, dodecaedro e icosaedro.
- Los perfiles 2D pueden permanecer planos o extruirse en profundidad para convertirse en volúmenes editables.
- Las formas tienen parámetros propios; cada pieza conserva posición, rotación y escala independiente en X, Y y Z.

## Edición en el visor

`TransformControls` ofrece modos mover/rotar/escalar con teclado G/R/S, ejes visibles, coordenadas locales o globales y ajuste a rejilla configurable. El ajuste a piezas está activo por defecto: durante el movimiento alinea las caras de las cajas envolventes en coordenadas del mundo dentro de una tolerancia editable de 2 mm; se puede apagar desde la barra del visor. Los cambios de una operación de arrastre se guardan como una sola acción en el historial.

El clic derecho sobre una pieza abre acciones para duplicarla, ocultarla, eliminarla u operar con otra pieza 3D. Las operaciones paramétricas disponibles son unión, resta A − B, resta B − A, intersección, diferencia simétrica y soldadura de vértices con tolerancia ajustable. También se puede abrir el menú contextual con la tecla de menú o Mayús+F10 cuando el visor tiene el foco. La lista de operaciones permite cambiar el tipo, ajustar la tolerancia de soldadura o revertir la operación; deshacer/rehacer incluye estas acciones.

Las formas fuente conservan su tipo, parámetros, posición, rotación y escala. La vista previa vuelve a calcular las operaciones desde esas piezas. Para mantener resultados previsibles, cada pieza puede pertenecer a una sola operación CSG; se pueden combinar varias operaciones sobre pares independientes. Un perfil 2D necesita extrusión para usarse en una operación. El ajuste entre piezas usa cajas envolventes alineadas a los ejes, así que en formas giradas la alineación es respecto de sus límites proyectados.

La pieza seleccionada muestra cotas X/Y/Z proyectadas desde su caja envolvente local a un SVG superpuesto; por eso las líneas y etiquetas permanecen legibles cuando cambia la cámara. Los cuadros de los extremos redimensionan la geometría y su parámetro asociado, y se pueden operar con teclado. En perfiles planos solo se muestran las cotas con extensión distinta de cero. En formas radiales, cambiar un eje conserva la sección circular/radial; en perfiles personalizados el eje arrastrado se ajusta de manera independiente.

## Archivos y compatibilidad

Los proyectos nuevos se guardan en `.vcparam.json`, payload `visualcorp.parametric-solids` v3, con operaciones CSG como registros paramétricos. Se siguen leyendo archivos v1 y v2: se conservan tipos, parámetros y transformaciones; los modelos anteriores reciben una lista vacía de operaciones CSG. El borrador local busca claves v3, v2 y v1, y escribe en la nueva clave v3 sin borrar las fuentes anteriores.

El preview booleano de unión/resta/intersección/soldadura sigue siendo experimental y no produce sólidos CAD certificados, STEP, STL ni planos de fabricación. La biblioteca requiere geometría cerrada y puede fallar con caras degeneradas o tolerancias numéricas; ante un fallo el visor vuelve a mostrar las piezas fuente y presenta un aviso.

## Referencias de implementación

- Three.js r0.187 declarado por el proyecto; geometrías y controles vienen de la dependencia ya instalada.
- [TransformControls](https://threejs.org/docs/pages/TransformControls.html), [ShapeGeometry](https://threejs.org/docs/pages/ShapeGeometry.html) y [ExtrudeGeometry](https://threejs.org/docs/pages/ExtrudeGeometry.html).
- [Vector3.project](https://threejs.org/docs/pages/Vector3.html) convierte los puntos del mundo a NDC para proyectar las cotas sobre la capa SVG.
- Referencia visual indicada por el usuario: [Math Figures — Composite 3D Shape](https://mathfigures.com/composite-3d-shape). Se retoma el patrón de piezas paramétricas y vista de composición, sin copiar su implementación.
- Catálogos revisados para el menú contextual: Magic UI (la búsqueda específica devolvió recursos visuales decorativos, sin menú de acciones de modelado); documentación oficial de shadcn Context Menu (el registro local no tenía componentes configurados); documentación y fuente de HeroUI Dropdown v3 (no ofrece el disparador contextual del canvas y el paquete React no está instalado). Se usa un panel propio con controles HTML semánticos, teclado Escape y Mayús+F10, estilos receptivos existentes y sin paquetes nuevos.
