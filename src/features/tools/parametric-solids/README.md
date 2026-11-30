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

## Materiales, texturas e iluminación

Cada pieza puede conservar color/tinte, rugosidad, metallicidad, relieve, repetición y giro de textura. Incluye patrones de cuadrícula, franjas, puntos, ladrillo, madera y grano; también permite cargar una imagen PNG, JPEG o WebP local. Las imágenes se reducen a un máximo de 512 px por lado, se comprimen y se integran en el proyecto, sin subirlas a un servicio remoto. Se limita a 1,5 MB el total de imágenes integradas por proyecto para mantener controlado el almacenamiento local; el editor informa cuando se alcanza ese límite.

Se puede arrastrar una imagen directamente al área de textura para aplicarla a toda la pieza. El área **Diseño en una cara** permite cargar o soltar otra imagen y colocarla con un clic sobre una pieza paramétrica visible. El editor detecta el grupo de triángulos conectado que forma esa cara, calcula su área en mm² y recorta el diseño contra esa superficie para que siga la malla exterior. La imagen conserva su proporción; el tamaño y el giro se pueden ajustar después. En superficies curvas el área corresponde a una aproximación local de la malla, limitada por un cambio de normal de 35°. Las operaciones booleanas compuestas no aceptan colocación directa: hay que editar una pieza fuente. El proyecto admite hasta 64 diseños en total y 24 por pieza.

Los controles de iluminación guardan presets de estudio, luz día, cálida y dramática, o valores personalizados para ambiente, luz principal, relleno, entorno PBR, dirección y sombras. Las sombras usan un solo mapa direccional de 1024 × 1024 y pueden apagarse desde el inspector. Los resultados CSG usan los parámetros de superficie de la primera pieza operando; las piezas originales conservan sus propios materiales editables.

## Archivos y compatibilidad

### Trabajo en 2D y 3D

- Las vistas frontal, lateral y superior usan proyección ortográfica en la misma escena. Comparten piezas, selección e historial con la vista en perspectiva.
- La vista de cara muestra dimensiones proyectadas en mm y área de superficie en mm². La imagen respeta el contorno y los huecos. El arrastre del arte ajusta a guías de centro y cuartos cuando pasa cerca. El inspector también admite desplazamiento numérico, centrado, giro, tamaño, reemplazo de imagen y reasignación a otra cara de la misma pieza. «Encajar diseño completo» busca un rectángulo inscrito en caras planas, manteniendo la proporción y el giro.
- En un cilindro circular regular se informa por separado el desarrollo lateral del cilindro ideal. El editor de arte sigue usando la proyección local sobre el fragmento de malla seleccionado. Las superficies resultantes de booleanas no mantienen identidad de cara entre regeneraciones, por lo que se editan los diseños en las piezas fuente.
- Las vistas y la presentación pertenecen al visor. El archivo conserva las medidas, la posición de las piezas y el arte aplicado; la cámara y los estados temporales de presentación quedan fuera del proyecto.

Los proyectos nuevos se guardan en `.vcparam.json`, payload `visualcorp.parametric-solids` v5, con parámetros de superficie, iluminación, operaciones CSG e imágenes/diseños por cara. Se siguen leyendo archivos v1 a v4: se conservan tipos, parámetros, transformaciones, operaciones, superficies e iluminación presentes; los campos de diseños por cara se inicializan vacíos. El borrador local busca claves v5, v4, v3, v2 y v1, y escribe en la clave v5 sin borrar las fuentes anteriores.

El preview booleano de unión/resta/intersección/soldadura sigue siendo experimental y no produce sólidos CAD certificados, STEP, STL ni planos de fabricación. La biblioteca requiere geometría cerrada y puede fallar con caras degeneradas o tolerancias numéricas; ante un fallo el visor vuelve a mostrar las piezas fuente y presenta un aviso.

## Referencias de implementación

- Three.js r0.187 declarado por el proyecto; geometrías y controles vienen de la dependencia ya instalada.
- [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html), [Texture](https://threejs.org/docs/pages/Texture.html), [RoomEnvironment](https://threejs.org/docs/pages/RoomEnvironment.html), [PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html), [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) y [LightShadow](https://threejs.org/docs/pages/LightShadow.html) documentan materiales PBR, espacio de color, reflejos de entorno y configuración de sombras.
- [TransformControls](https://threejs.org/docs/pages/TransformControls.html), [ShapeGeometry](https://threejs.org/docs/pages/ShapeGeometry.html) y [ExtrudeGeometry](https://threejs.org/docs/pages/ExtrudeGeometry.html).
- [DecalGeometry](https://threejs.org/docs/pages/DecalGeometry.html) proyecta el diseño sobre una geometría temporal que contiene solo la cara detectada; esto recorta el arte al contorno de la malla y evita que pase a caras vecinas.
- [Vector3.project](https://threejs.org/docs/pages/Vector3.html) convierte los puntos del mundo a NDC para proyectar las cotas sobre la capa SVG.
- Referencia visual indicada por el usuario: [Math Figures — Composite 3D Shape](https://mathfigures.com/composite-3d-shape). Se retoma el patrón de piezas paramétricas y vista de composición, sin copiar su implementación.
- Catálogos revisados para el menú contextual: Magic UI (la búsqueda específica devolvió recursos visuales decorativos, sin menú de acciones de modelado); documentación oficial de shadcn Context Menu (el registro local no tenía componentes configurados); documentación y fuente de HeroUI Dropdown v3 (no ofrece el disparador contextual del canvas y el paquete React no está instalado). Se usa un panel propio con controles HTML semánticos, teclado Escape y Mayús+F10, estilos receptivos existentes y sin paquetes nuevos.
