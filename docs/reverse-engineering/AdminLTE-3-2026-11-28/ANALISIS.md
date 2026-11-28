# AdminLTE 3 · Dashboard v3

**Fecha:** 2026-11-28
**Estado:** investigación terminada; captura bruta excluida del repositorio.
**Resultado en Visual Corp Suite:** no hizo falta cambiar la interfaz. El panel ya cubre los patrones útiles con datos y permisos propios.

## Qué se conservó

Se clonó el repositorio oficial completo de AdminLTE y se dejó en el tag **v3.2.0**, commit `bd4d9c72931f1dd28601b6bfb387554a381ad540`:

`E:\VISUAL CORP\work\research-repositories\AdminLTE-v3.2.0`

El clone incluye el historial Git, el archivo LICENSE del proyecto y los avisos que forman parte del repositorio. No se ejecutaron sus scripts ni dependencias. La página objetivo está en `index3.html`; la configuración de gráficos, en `dist/js/pages/dashboard3.js`.

La copia es una referencia de estudio, no una dependencia ni una plantilla conectada al producto. El proyecto v3.2.0 declara MIT y exige conservar los avisos de copyright y licencia al redistribuir copias o partes sustanciales. Los plugins, imágenes y otros recursos incluidos conservan sus propios avisos; revisar cada uno antes de reutilizarlo en una publicación.

## Evidencia y alcance

- URL pública inspeccionada: [AdminLTE 3 · Dashboard 3](https://adminlte.io/themes/v3/index3.html).
- REA abrió la página en Chromium 158.0.8127.88 y capturó DOM y árbol de accesibilidad a 1440 × 1000. Evidencia de la página: `ev_4ae2ce9c1c8024099ae4564853835b5d2603ee465761dc107b691dd3231b27c3`.
- Una segunda sesión a 390 × 844 hizo clic en el control `data-widget=pushmenu`; la acción terminó correctamente y el menú lateral quedó en el árbol accesible. Evidencia: `ev_95de4db6c50464c0ca1702da86f6d71d259eb0d487b823b826915b46dab6cefc`.
- La captura REA completa se conserva solo en el worktree local y está excluida del repositorio: contiene el HTML íntegro del sitio de referencia. Este documento retiene la síntesis verificable. Las sesiones fueron controladas y terminaron; esto no demuestra el estado de otros navegadores.
- No se midió `scrollWidth` ni se comparó visualmente el desbordamiento en móvil; la captura móvil verifica el menú, no certifica cero overflow. No se guardaron cuerpos de red.
- La nota compartida de componentes y accesibilidad mencionada en las instrucciones del proyecto no aparece en esta bóveda: la raíz disponible contiene `01 Proyectos` y `02 IA y memoria`, pero no `01 Sistema`. Se consultaron los catálogos activos y sus fuentes oficiales.

## Lo observado en la página

1. **Estructura:** barra superior con búsqueda y accesos de mensajes/notificaciones; identidad de usuario y navegación lateral agrupada; encabezado de página y breadcrumb.
2. **Dos columnas en escritorio:** una tarjeta de visitantes, una tabla de productos, una tarjeta de ventas y un resumen con tres tasas.
3. **Comparaciones:** la tarjeta de visitantes muestra la semana actual frente a la anterior; la de ventas muestra este año frente al anterior. Cada una pone el total y la variación antes del gráfico.
4. **Tabla resumida:** producto, precio, cambio de ventas, unidades y acción de detalle. El HTML la coloca en un contenedor `table-responsive`.
5. **Menú móvil:** el control lateral abre el menú en la vista estrecha. La guía oficial describe el sidebar colapsado y opciones de layout responsive.
6. **Datos y enlaces de demostración:** 820 visitantes, $18,230, precios, unidades y porcentajes están escritos directamente en el HTML. `dashboard3.js` contiene arreglos de datos fijos para Chart.js. Los enlaces View Report usan `javascript:void(0)` y las acciones de producto apuntan a `#`; no constituyen un reporte conectado ni métricas reales.
7. **Accesibilidad observada:** el árbol reconoce la tabla y los títulos, pero varios controles solo anuncian glifos de Font Awesome y las gráficas canvas no exponen la serie como texto equivalente. Es una maqueta visual; no trasladar estas omisiones al Suite.

## Comparación con Visual Corp Suite

Se revisó el estado publicado `origin/main` en `45f330b` desde una rama de trabajo aislada. El checkout principal con cambios locales no se tocó.

| Idea de AdminLTE | Situación actual del Suite | Decisión |
| --- | --- | --- |
| Métrica principal con tendencia y comparación temporal | El panel unificado ya dibuja tendencias de 14 días para ventas y cotizaciones; ofrece etiquetas accesibles, estado de actualización, tratamiento de errores y límites de consulta. | Reutilizar el panel actual. No duplicar otra gráfica en el home. |
| Resumen visual de productos | Finanzas ya presenta la composición de ventas por familia/categoría, porcentaje, pedidos y unidades desde líneas del POS, con filtrado. | Conservarlo en Finanzas. Una tabla de productos individuales solo tendría sentido con una necesidad confirmada y una agregación validada por SKU. |
| Tasas de conversión de tienda | La referencia usa valores fijos de ejemplo. No se verificó una fuente de sesiones y conversiones para el Suite. | No mostrar tasas hasta integrar y validar esa fuente. |
| Atajos operativos | El home ya prioriza accesos por perfil y permisos. | El diseño actual está más cerca de las tareas de Visual Corp. |
| Notificaciones con contadores | En la referencia son números fijos. | Usar solo conteos de una fuente operativa conectada y autorizada. |

Enlaces al código existente: [DashboardPages.tsx](../../../src/pages/admin/DashboardPages.tsx), [estilos del home](../../../src/pages/admin/unified-home.css) y [desglose financiero por familia](../../../src/pages/operations/OperationsFinance.tsx).

### Compatibilidad técnica

- AdminLTE 3.2.0 declara Bootstrap 4.6, jQuery 3.6, Popper 1 y Chart.js 2.9 entre sus dependencias.
- El Suite usa React 19, TypeScript, Vite 8, Tailwind 4, estilos compartidos y Recharts 3.10.1. Ya está presente `@heroui/styles` 3.2.7.
- Copiar su shell o instalar esos plugins duplicaría el layout compartido y agregaría una pila antigua que no hace falta para las vistas actuales. Se conserva solo el repositorio de referencia; no se añadió ninguna dependencia al producto.
- Los patrones que sí se pueden adaptar después son el orden de lectura de métricas, la comparación explícita contra un periodo anterior y una tabla resumida dentro de `.table-wrap`, con datos reales, estados de carga/error, etiquetas accesibles y reglas responsive del proyecto.

## Catálogos de UI consultados

- **Magic UI MCP:** búsqueda concreta de gráficas, visualización y tarjetas de dashboard; solo devolvió `line-shadow-text`, que no representa datos ni encaja aquí. La fuente del proyecto declara MIT.
- **shadcn:** el MCP indicó que su contexto de proyecto no tenía registros disponibles. El `components.json` de Visual Corp Suite sí declara `@magicui`, por lo que esa respuesta del MCP no certifica ese registro. Se usó la documentación oficial de [Chart](https://ui.shadcn.com/docs/components/base/chart), que indica Recharts 3; el Suite ya usa Recharts 3.10.1, así que no se añadió un wrapper ni otro paquete. La fuente oficial declara MIT.
- **HeroUI MCP:** se abrieron las guías de Card y Table. Table ofrece un contenedor de desplazamiento para contenido tabular y Card estructura título/descripción/acciones. No se instaló `@heroui/react`, no se copió el ejemplo y no se necesitaba un componente para esta investigación. La rama v3 del paquete React declara MIT; el MCP conectado avisó que su cliente está en 1.1.4 y recomienda reinicio para usar 1.2.0.
- Las guías consultadas fueron [layout v3.2](https://adminlte.io/docs/3.2/layout.html), [sidebar v3.2](https://adminlte.io/docs/3.2/components/main-sidebar.html) y [licencia v3](https://adminlte.io/docs/3.1/license.html). La referencia HTML usa Bootstrap 4 y Chart.js 2; la página y el paquete revisados muestran la versión 3.2.0.

## Cierre de preguntas

- **Componentes del dashboard:** respondido; estructura, módulos y comparaciones documentados arriba y en la copia del tag.
- **Comportamiento útil visible:** parcialmente respondido; se verificó cargar la página y abrir el menú móvil. No se hicieron interacciones con cuentas ni se capturó tráfico.
- **Datos reales:** respondido; las métricas y filas inspeccionadas son demostrativas y están hardcodeadas.
- **Compatibilidad con Suite:** respondido; los patrones principales ya tienen equivalentes; el shell y las gráficas de v3 no son una buena importación directa.
- **Licencias:** respondido para el repositorio AdminLTE v3.2.0; los avisos de sus dependencias y recursos se deben revisar por separado antes de redistribuirlos.
- **Cambios de producto:** no se propuso un cambio de UI porque duplicaría capacidades vigentes o requeriría una fuente de datos no confirmada. La copia, la evidencia y esta guía son los entregables reutilizables.

## Fuentes

- [AdminLTE v3 Dashboard 3](https://adminlte.io/themes/v3/index3.html)
- [Código fuente v3.2.0](https://github.com/ColorlibHQ/AdminLTE/tree/v3.2.0)
- [LICENSE v3.2.0](https://raw.githubusercontent.com/ColorlibHQ/AdminLTE/v3.2.0/LICENSE)
- [Package v3.2.0](https://raw.githubusercontent.com/ColorlibHQ/AdminLTE/v3.2.0/package.json)
- [Magic UI](https://github.com/magicuidesign/magicui) · [HeroUI Card](https://heroui.com/docs/react/components/card) · [HeroUI Table](https://heroui.com/docs/react/components/table) · [HeroUI React v3 package](https://github.com/heroui-inc/heroui/blob/v3/packages/react/package.json) · [shadcn/ui](https://github.com/shadcn-ui/ui)
