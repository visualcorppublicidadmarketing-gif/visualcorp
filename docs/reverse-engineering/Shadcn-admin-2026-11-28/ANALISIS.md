# Ingeniería inversa — Shadcn Admin y Shadcnblocks

**Fecha:** 2026-11-28
**Estado:** investigación cerrada; ideas aplicables integradas en el panel en la rama de revisión; sin publicar a producción.
**Alcance:** `https://shadcn-admin.netlify.app/users`, los screenshots entregados por el usuario y `https://www.shadcnblocks.com/admin-dashboard`.

## Resultado aplicado

La Suite ya tenía filtros por texto, perfil y estado, tarjetas con detalle de acceso, protección de la cuenta propietaria y operaciones por perfil. Conservé esa gestión específica y añadí al directorio:

- Orden por nombre o último ingreso reciente.
- Paginación de 10, 25 o 50 cuentas, con controles anterior/siguiente.
- Reinicio de página al cambiar filtro, orden o tamaño, y ajuste si el directorio se reduce.
- Controles con etiquetas accesibles, foco visible, wrap responsive y el aspecto/tokens existentes.

El cambio vive en el `TeamAccess` ya compartido; no agrega una tabla o una segunda gestión paralela, una dependencia, datos demo ni migraciones. Se mantiene el diseño de tarjetas porque cada cuenta tiene capacidades, perfiles y acciones gobernadas que una tabla corta ocultaría.

## Shadcn Admin: observación y fuente

La página `/users` muestra un directorio con búsqueda, filtros de estado y rol, selección de filas, columnas Username, Name, Email, Phone, Status y Role, acciones por fila y paginación configurable. La demo pública distingue Active, Invited y Suspended. En la captura, elegir Active reduce el resultado a 127 cuentas y 13 páginas; sin filtro la interfaz expone 50 páginas de 10. El total de 500 se infiere de la paginación, y el repositorio genera registros de demostración con Faker. Ningún nombre, correo, teléfono, estado, rol o cifra de la demo se copió a Visual Corp.

La captura REA completa de 10 registros se conserva solo en el worktree local y está excluida del repositorio porque contiene el DOM íntegro y datos ficticios de la demo. La síntesis de hallazgos se conserva aquí: incluye la vista inicial, menú Status, filtro Active y captura móvil de 390 × 844. En el árbol de accesibilidad aparecen skip link, encabezado, nombres de controles, cabeceras y paginación. Ese árbol móvil conserva las columnas en el DOM, pero no basta para afirmar que la tabla no se desborda. La captura observa interacciones de interfaz; no demuestra almacenamiento remoto ni persistencia del filtro.

La fuente oficial identificada es [`satnaing/shadcn-admin`](https://github.com/satnaing/shadcn-admin), release v2.2.1, commit `0217f8c`. Su código está bajo MIT. Se podrían reutilizar partes de código manteniendo el aviso y texto de la licencia; esto no licencia por sí solo marcas, imágenes o dependencias de terceros. El repositorio usa piezas como TanStack Table, Radix/shadcn y TanStack Router; la Suite usa React Router y no tiene TanStack Table ni los componentes React de shadcn. No se copió código fuente externo: la paginación y ordenamiento se implementaron sobre el directorio y los estilos que ya usa la Suite, sin añadir dependencias.

Fuentes del proyecto MIT:

- [Repositorio](https://github.com/satnaing/shadcn-admin)
- [Manifiesto v2.2.1](https://github.com/satnaing/shadcn-admin/blob/v2.2.1/package.json)
- [Licencia MIT v2.2.1](https://github.com/satnaing/shadcn-admin/blob/v2.2.1/LICENSE)
- [Implementación de Users](https://github.com/satnaing/shadcn-admin/tree/v2.2.1/src/features/users)
- [Tabla de usuarios](https://github.com/satnaing/shadcn-admin/blob/v2.2.1/src/features/users/components/users-table.tsx)
- [Columnas](https://github.com/satnaing/shadcn-admin/blob/v2.2.1/src/features/users/components/users-columns.tsx)
- [Datos Faker de demostración](https://github.com/satnaing/shadcn-admin/blob/v2.2.1/src/features/users/data/users.ts)
- [Componentes UI compartidos](https://github.com/satnaing/shadcn-admin/tree/v2.2.1/src/components/ui)

No se comprobó que Netlify sirva exactamente el release v2.2.1; la etiqueta identifica la versión del repositorio, no necesariamente el build publicado.

## Shadcnblocks: patrones observados y límites

La página oficial describe un kit de administración comercial. El demo Users expone cuatro métricas, filtros combinables por texto/estado/rol, selección y acciones en filas, detalle mediante panel y paginación. El dashboard muestra tarjetas KPI, gráficas y filtros de período/canal. Los screenshots del usuario también muestran preferencias visuales, una bandeja de mensajes, tabla de tareas y vistas de analítica.

Su [licencia](https://www.shadcnblocks.com/license) limita el uso del Admin Kit al producto final cubierto por la licencia y restringe la redistribución o publicación de derivados como kit, plantilla o biblioteca. Los [términos](https://www.shadcnblocks.com/terms) restringen la descarga masiva y el scraping. No se descargó ni copió el kit, su código, assets, catálogo ni datos de demo. Se retuvieron únicamente ideas de interacción que pudimos recrear con código propio.

No se añadieron las cuatro tarjetas de métricas del demo: el panel existente ya usa métricas por rol/permisos, ventas y cotizaciones, y no debemos trasladar cifras ficticias. Tampoco se creó un chat ni otro panel de configuración; el `ThemeProvider` y `NavigationStylePicker` ya cubren tema claro/oscuro/sistema y preferencias de navegación. La bandeja de dos paneles, las vistas de tareas y nuevos widgets analíticos pueden orientar módulos futuros si existe un flujo y datos reales que los justifiquen.

## Comparación de componentes y tecnología

- **Stack existente revisado:** React 19, TypeScript, Vite 8, React Router 7, Tailwind 4, `@heroui/styles` 3.2.7, Recharts y Lucide. El shell, `TeamAccess`, sus filtros y sus breakpoints existentes son el patrón local que se debe mantener.
- **shadcn:** el MCP de registries indicó que no había un registry configurado en su propio contexto de consulta. El `components.json` del proyecto sí declara `@magicui`. Para la tabla se abrió la [guía oficial de Data Table](https://ui.shadcn.com/docs/components/base/data-table), que recomienda construir el comportamiento que cada directorio necesita con TanStack Table, en vez de imponer una tabla universal. No se añadió TanStack.
- **Magic UI:** se buscó `admin dashboard user management table pagination`; devolvió botones de interacción y confetti, sin un directorio o tabla aplicable. No se eligió un componente animado.
- **HeroUI v3:** se revisaron docs de Table y Drawer. Describen soporte de accesibilidad y contenedor desplazable para tablas, pero el proyecto instala solo `@heroui/styles`, no `@heroui/react`. Agregar otro sistema de componentes no mejora este cambio pequeño, por lo que se mantuvo CSS/HTML semántico existente.
- **Obsidian:** no apareció la nota compartida `01 Sistema/Diseño web/Recursos de interfaz, accesibilidad y MCP` en la bóveda disponible. Se usaron las instrucciones locales y las fuentes oficiales señaladas arriba; la ausencia queda registrada como limitación de contexto.

## Siguiente uso

Usar el directorio de usuarios como ejemplo de adaptación de referencias: medir primero qué existe, preservar las reglas del producto, añadir solo el comportamiento que falta y validar licencias antes de incorporar código. Si en otro momento se necesita una tabla tabular para otra entidad, mantenerla dentro de `.table-wrap` o convertir sus filas a tarjetas en móvil, con filtros que envuelvan y sin overflow horizontal.

## Comprobación del cambio

- `npm ci --no-audit --no-fund`: completó con el lockfile del worktree.
- `npm run typecheck`: pasó en el worktree actualizado.
- `npm run build`: pasó en el worktree actualizado. Vite advierte que varios chunks superan 500 kB; la compilación terminó correctamente y no se incorporó una dependencia para este cambio.
- No se ejecutaron pruebas automatizadas ni se modificó una base de datos. La implementación se compila, pero la interacción autenticada no se probó con una cuenta del equipo.
