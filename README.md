# Visual Corp Suite

Aplicación web de Visual Corp para su sitio público y herramientas internas de administración y operaciones. Comparte una base de componentes y estilos; las páginas activas están organizadas en módulos React con TypeScript.

## Requisitos

- Node.js 22 o superior.
- npm, incluido con la instalación oficial de Node.js.

## Desarrollo local

En esta carpeta, instala las dependencias y arranca Vite:

```powershell
npm install
npm run dev -- --host 127.0.0.1
```

Para validar los tipos y generar la compilación de producción:

```powershell
npm run typecheck
npm run build
```

La compilación de producción se puede previsualizar con `npm run preview`. El comando `npm run build:checked` ejecuta la comprobación de tipos antes de compilar.

## Configuración de Supabase

Crea `.env.local` a partir de `.env.example` y configura `VITE_SUPABASE_URL` junto con `VITE_SUPABASE_PUBLISHABLE_KEY`. También se acepta `VITE_SUPABASE_ANON_KEY` para proyectos existentes. Estas variables públicas no sustituyen las políticas de acceso: activa y valida RLS en Supabase. Nunca pongas una clave `service_role` en el navegador ni en variables `VITE_*`.

La aplicación admite un modo local para los datos del espacio de trabajo cuando no hay variables de Supabase; se conservan en `localStorage` del navegador. Los paneles privados requieren Supabase Auth y los roles correspondientes. Con Supabase configurado, la aplicación consulta o guarda datos remotos según cada módulo; los datos guardados localmente no se sincronizan automáticamente entre dispositivos.

Las migraciones versionadas están en `supabase/migrations/`. Revisa el estado local y remoto antes de aplicar cambios. El despliegue web de Vercel no ejecuta migraciones: sigue el procedimiento de `docs/FLUJO_TRABAJO_EN_PARALELO_Y_PUBLICACION.md` y la guía de datos en `docs/MIGRACION_Y_RESPALDOS.md`.

## Rutas principales

- Sitio público: `/`, `/servicios`, `/nosotros`, `/como-trabajamos`, `/contacto`, `/cotizador`, `/tienda`, `/portafolio`, `/blog` y `/publicaciones`.
- Administración: `/admin`, `/admin/sitio`, `/admin/contenido`, `/admin/solicitudes` y `/admin/sugerencias`.
- Operaciones: /operaciones, /operaciones/pos, /operaciones/cotizador, /operaciones/inventario, /operaciones/compras, /operaciones/clientes, /operaciones/marketing y /operaciones/herramientas/solidos-3d.

La tienda incluye una colección visual de ejemplos en `/tienda?coleccion=souvenirs`. Revisa [docs/GALERIA_SOUVENIRS_TIENDA.md](docs/GALERIA_SOUVENIRS_TIENDA.md) para el flujo y el cuidado de sus imágenes.

Los perfiles configurables y la matriz de permisos ya están aplicados en Supabase con validación de servidor y RLS. Consulta [docs/MODELO_USUARIOS_ROLES_Y_PERMISOS_VISUAL_CORP.md](docs/MODELO_USUARIOS_ROLES_Y_PERMISOS_VISUAL_CORP.md) para el flujo de asignación, los límites de cuentas y el estado de verificación. Una cuenta nueva debe iniciar sesión una vez antes de que se le pueda asignar un perfil.

Las páginas privadas requieren una sesión válida y el rol correspondiente cuando Supabase está configurado.

## Estructura del código

- `src/App.tsx`: rutas y composición de la aplicación.
- `src/app/`: contexto de datos compartidos y estructura visual.
- `src/components/`: componentes reutilizables de administración y operaciones.
- `src/pages/admin/` y `src/pages/pos/`: páginas y flujos internos.
- `src/public-site/`: páginas públicas, componentes del sitio y cotizador.
- `src/lib/`, `src/data/` y archivos `.ts`: reglas de negocio, acceso a datos, modelos y contenido que no son componentes visuales.
- `src/legacy-reference/`: código antiguo conservado como referencia; no forma parte de las rutas activas.

Los componentes visuales usan `.tsx`; los módulos de lógica, datos y estilos mantienen la extensión que corresponde a su contenido (`.ts`, `.json` o `.css`). No conviertas un archivo de lógica a `.tsx` si no contiene JSX.

## Flujo de cambios y publicación

GitHub Actions instala las dependencias con `npm ci --no-audit --no-fund` y ejecuta `npm run build` en cada pull request y actualización de `main`. Vercel está vinculado al repositorio `visualcorppublicidadmarketing-gif/visualcorp`, usa `main` como rama de producción y despliega los cambios de GitHub automáticamente. `vercel.json` declara `git.deploymentEnabled: true` y el workflow lo verifica para evitar que una modificación del repositorio apague los despliegues sin detectarlo. La opción de crear despliegues desde Git también debe permanecer habilitada en Vercel. La publicación de cambios de base de datos se revisa y ejecuta por separado; no se incluye en el build de Vercel.

Consulta `docs/FLUJO_TRABAJO_EN_PARALELO_Y_PUBLICACION.md` para el flujo detallado y `docs/SISTEMA_VISUAL_COMPARTIDO.md` para los estilos compartidos.

## Referencias conservadas

La carpeta `src/legacy-reference/` contiene material de referencia. No importes sus datos, tarifas, migraciones ni activos en Visual Corp sin cotejar su procedencia y vigencia. Los precios y especificaciones comerciales deben permanecer pendientes hasta confirmarlos con una fuente vigente.

## Continuidad del trabajo

### Modelador de sólidos paramétricos · 28 de noviembre de 2026

- Herramienta privada en /operaciones/herramientas/solidos-3d con seis primitivas editables, colocación por cara, operaciones de sólido/vaciado, historial y proyectos .vcparam.json.
- La vista CSG es experimental; el archivo conserva parámetros y transformaciones originales. No produce mallas CAD ni planos certificados.

### Resumen diario de Finanzas · 26 de noviembre de 2026

- **Estado.** Publicado en Vercel Production mediante PR [#410](https://github.com/visualcorppublicidadmarketing-gif/visualcorp/pull/410), merge `b10e59a`. Despliegue `READY`; la ruta `/operaciones/finanzas/resumen-diario` responde HTTP 200.
- **Ruta.** Finanzas → Resumen diario, `/operaciones/finanzas/resumen-diario`. La vista sigue el día actual de Ecuador continental y enlaza con el resumen semanal. Ventas, cobros y reembolsos usan la lectura compartida de Finanzas y sus permisos.
- **Verificación.** Compilación y pruebas de rutas y resumen semanal aprobadas. Chrome con datos simulados verificó cambio de día, atribución de cobros y reembolsos, filtros, permisos y ausencia de desbordamiento de 320 a 1600 px.

- **Sugerencias de mejora (25 de noviembre de 2026):** nueva página privada `/admin/sugerencias`, visible en «Administración». Permite registrar propuestas para el sitio, el local físico, atención, procesos, equipo u otras áreas; filtra por texto, categoría y estado, y el seguimiento de estado requiere permiso de edición del equipo. La tabla `admin_suggestions` y sus políticas RLS están definidas en `supabase/migrations/20261125193000_admin_suggestions.sql`. Implementación preparada para publicar; la migración queda pendiente de aplicación en Supabase. `npm run build:checked` y `git diff --check` pasaron.

### Herramientas paramétricas 2D/3D · 25 de noviembre de 2026

- **Monogramas:** V1 disponible en `/operaciones/herramientas/monogramas`, con capas editables, lienzo 2D, vista de extrusión 3D y exportación SVG/JSON. La interfaz admite mm y cm; la caja admite mm, cm y pulgadas, y el ancho de impresión QR admite mm y cm. Las medidas internas y los archivos de fabricación permanecen en mm para conservar escala y compatibilidad.
- **Precisión:** los campos físicos admiten incrementos de 0,1 mm y 0,01 cm; Caja conserva incrementos de 0,01 in. El esquema `.vcmg.json` v1 sigue almacenando medidas en mm y acepta una preferencia opcional de visualización.
- **Límites:** el editor de monogramas aún no une capas, valida puentes/islas ni exporta STL/3MF; SVG es vectorial y requiere revisión de fabricación. La documentación e investigación están en [Monogramas](docs/reverse-engineering/Monogramas-2026-11-25/IMPLEMENTACION_V1.md), [arquitectura paramétrica](docs/reverse-engineering/BurroCreativo-2026-11-25/ANALISIS_ARQUITECTURA_GENERADORES.md) y [roadmap](docs/reverse-engineering/HERRAMIENTAS_PARAMETRICAS_ROADMAP_2026-11-25.md).

### Búsqueda de tazas en el POS · 23 de noviembre de 2026

- **Causa:** los SKU físicos PF003 y PF007 están publicados en el mismo catálogo que lee el POS y el cotizador. Se llaman «Jarro» y describen el producto como taza; la búsqueda del POS no consultaba la descripción, mientras el cotizador sí.
- **Corrección local:** el buscador del POS incluye ahora la descripción y reconoce consultas en singular/plural. La ayuda del campo indica que también busca por descripción. No cambian el catálogo, inventario, precios ni migraciones.
- **Verificación:** lectura de catálogo en Supabase confirmó PF003/PF007; una búsqueda funcional de «tazas» devolvió ambos SKU; `npm run build:checked` y `git diff --check` pasaron.
- **Estado:** publicado mediante el PR [#377](https://github.com/visualcorppublicidadmarketing-gif/visualcorp/pull/377), integrado en `main` en `c9e3dabc39cae20a63d9e8acd4af24820a4c09ec`; Vercel Production `READY` y `/operaciones/pos` responde HTTP 200.

### Barra vertical global: refinamiento visual · 21 de noviembre de 2026

- **Dirección visual:** tirador vertical degradado azul, violeta y magenta, con reflejo satinado y brillo moderado. El reposo se integra con los fondos claros y oscuros; hover y arrastre hacen el acento más visible.
- **Alcance:** todas las barras verticales nativas en escritorio con puntero preciso, desde 1024 px. No cambia el tamaño ni el gesto nativo; las barras horizontales y la presentación táctil quedan intactas.
- **Accesibilidad:** alto contraste conserva el estilo del sistema; transparencia reducida usa colores sólidos; la transición solo existe si el usuario no reduce el movimiento.
- **Selección:** Originkit no ofreció una pieza específica para el control nativo; sus resultados de scroll son efectos animados. Magic UI y HeroUI ScrollShadow tampoco sustituyen ese control; shadcn no tiene registros configurados aquí. Se eligió CSS nativo sin dependencias nuevas.
- **Fuentes:** [CSS Scrollbars en MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scrollbars_styling), [`scrollbar-color`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-color), [CSS Scrollbars Module del W3C](https://www.w3.org/TR/css-scrollbars-1/) y [catálogo Originkit](https://www.originkit.dev/category/background-animation).
- **Verificación:** `npm run build:checked` pasó (TypeScript y Vite). La inspección visual del navegador no estuvo disponible en esta sesión por la configuración de Work.
- **Fuentes locales:** `src/styles/desktop-scrollbars.css`, importado desde `src/main.tsx`; registro en `docs/CHANGELOG_INTERNO.md`.

- **Usuarios y Accesos (19 de noviembre de 2026):** el panel incorpora solicitudes de usuarios de Google sin perfil, aprobación con perfil, descarte e invitaciones con mensaje copiable. La confirmación de registro se muestra después de recibir la respuesta de Supabase. El archivo `20261119184952_organization_access_requests.sql` coincide con la migración registrada en producción. La compilación y las pruebas locales de solicitudes y acceso manual pasaron.

- **Catálogo de ventas y existencias (19 de noviembre de 2026):** Inventario es la fuente única y comparte vínculos con POS y cotizador. Se corrigió el modo m² en Servicios del POS: ahora muestra 182 servicios por cantidad y 37 por área; si se pulsa m² desde Productos y artículos, el POS cambia a Servicios para mostrar las referencias. El selector del cotizador interno filtra Todo, Por unidad y Por medidas m², y busca por modo y unidad. Las lonas siguen sin stock unitario. Los 29 productos físicos del catálogo están vinculados a variantes `General` en Visual Corp · MAIN, con 5 unidades intencionales cada uno (145 en total). La auditoría aclara que no son conteos físicos; el saldo de 72 en la taza blanca existente se conservó intacto y separado porque su equivalencia con el SKU comercial no está confirmada. Las migraciones `20261118191907_enforce_integer_physical_catalog_sales.sql`, `20261118191916_pos_inventory_variants.sql` y `20261118193302_catalog_physical_integer_stock_guard.sql` siguen aplicadas; materiales medidos y venta por m² conservan fracciones. La corrección se integró mediante PR [#322](https://github.com/visualcorppublicidadmarketing-gif/visualcorp/pull/322); Vercel Production quedó `READY` desde `f4888148707aaef482e7661839bb4a2c30eaada0`. `npm run build:checked` pasó. Prompts, hallazgos y auditoría: [docs/ANALISIS_CATALOGO_POS_COTIZADOR_EXISTENCIAS_2026-11-18.md](docs/ANALISIS_CATALOGO_POS_COTIZADOR_EXISTENCIAS_2026-11-18.md).

- **Mantenimiento de dependencias y CI (16 de noviembre de 2026):** dependencias JavaScript actualizadas a las últimas versiones compatibles dentro de los rangos del proyecto; PGlite, Playwright, `@vercel/functions` y Supabase CLI 3.1.0 quedaron actualizados. TypeScript 7.0.2 pasa `npm run typecheck` y el build. El workflow usa `actions/checkout@v7`, `actions/setup-node@v7` con Node 22 y Ubuntu 24.04 para eliminar el runtime Node 20 y evitar el cambio flotante de `ubuntu-latest`. Las guías operativas usan `--remote` para la base alojada y preservan la confirmación manual; no se ejecutó ninguna migración. `npm audit` reporta cero vulnerabilidades.

- **Conciliación de datos fuente de inventario (13 de noviembre de 2026):** producción mantiene 749 filas pendientes (675 Visual Corp y 74 GigaPrint; 0 vinculadas y 0 excluidas). En Sublimación, 195/196 filas contienen `Stock Actual` y 142/196 `Stock Inicial`; 1 tiene `Entradas` y 22 tienen `Salidas`. La tabla ahora resume hasta cuatro valores fuente y la ficha presenta también estado y observaciones; el registro original sigue disponible. Se aclara que esos valores son referencias y no modifican saldos. La búsqueda ahora recorre todo el JSON de origen para encontrar campos que cambien entre hojas. `npm run build:checked` pasó; sin migración. Siguiente paso recomendado: definir y crear el catálogo Giga; producción tiene 0 artículos activos con alcance Giga. Después de cotejar su fuente, confirmar los saldos mediante conteo físico.

- **Tienda y búsqueda por familias (13 de noviembre de 2026):** la clasificación visible y la búsqueda se separan de `category_id`, que es un identificador interno compartido y no debe cambiar la familia que ve el cliente. La auditoría del catálogo también alinea “Campana Promo”, almohadas sublimadas, sustratos rígidos y fundas plásticas para camisetas con las familias existentes. Los helpers puros de familia, búsqueda y parámetros están en `src/public-site/storefrontCatalog.ts`; sus IDs de servicio derivan del tipo canónico `PublicServiceId` en `content.ts` y `category_id` se conserva solo en la consolidación técnica de rangos por cantidad. El término se sincroniza en `?buscar=` conservando otros parámetros del enlace, incluidos familia y producto. La lista y el comparador flotantes se apilan sobre la navegación móvil/tablet; las fichas restauran rangos de cantidad guardados y permiten quitar el producto desde la ficha o comparación. La categoría ahora se infiere con prioridad de los campos visibles del producto para no confundir materiales como lona o vinil con la familia; Displays y eventos se precargan con el servicio publicado `eventos`. Los nombres de producto repetidos se distinguen por SKU en la tienda y en la solicitud; la precarga añade el código para no asociar una tarifa solo por coincidencia de nombre. Tienda y cotizador comparten el máximo de 12 artículos en `src/public-site/quote/quoteConstants.ts`: se puede seguir quitando artículos de listas antiguas excedidas y los enlaces directos informan si la precarga se redujo al límite.
- **Precarga estable de tienda y tarifas vivas (13 de noviembre de 2026):** los enlaces de productos llevan también su SKU; `src/public-site/quote/storefrontQuoteAliases.ts` resuelve 56 códigos auditados por identidad y especificaciones, con modos que el cotizador carga. El cotizador consulta los productos publicados de `public_quote_catalog_products`, prioriza la coincidencia exacta de SKU y conserva la coincidencia exacta por nombre solo cuando hay un único resultado. Las bases unitarias/totales de las variantes con rangos verificadas se mantienen explícitas; los productos escalonados sin base comprobada aparecen para selección, pero dejan su estimado pendiente. Las tarifas publicadas siguen marcadas para validación comercial. Si la vista no está configurada o no responde, el formulario permite pedir revisión sin asignar una tarifa local desactualizada. Radiografía Alta Densidad y Boutique Manija Baja Densidad muestran sus pliegos/tamaños por separado. En solicitudes mixtas, una familia vacía por artículo ya no hereda la familia de otro producto y debe asignarse antes del envío.
- **Compatibilidad de enlaces al cotizador:** si el enlace no trae parámetros `familia`, los artículos conservan el servicio general indicado por `servicio`; si sí trae familias por artículo, los espacios vacíos se respetan para que una línea sin clasificación no tome la familia de otra.
- **Clasificación de taller y gran formato:** la categoría publicada es amplia; ahora el nombre de cada producto distingue displays de rótulos y letreros antes de aplicar esa familia general.
- **Rangos guardados en la tienda:** al volver a cargar la selección, solo se conservan cantidades que sigan disponibles para el producto publicado; la ficha vuelve a una opción vigente si el catálogo cambió.
- **Tienda reutilizable y cotización por rangos (16 de noviembre de 2026):** `src/public-site/storefrontCatalog.ts` comparte la consolidación de familias de cantidades entre la tienda y el cotizador. La cotización conserva el SKU de origen para encontrar el registro publicado, pero la ficha no presenta el SKU de una variante como código de toda la familia. El rango elegido se conserva como contexto y el mínimo solo inicia el campo de cantidad; el resumen indica que falta confirmar la cantidad exacta. Las páginas del catálogo se consolidan juntas para que los rangos no se dupliquen si una familia cruza el límite de paginación. Los grids de productos usan el ancho disponible del componente y bajan de 4 a 2 columnas hasta 1260px, y a 1 hasta 600px, incluso con barra lateral abierta. La revisión del catálogo publicado encontró 247 productos, 73 sin descripción ni características; se mantienen textos genéricos en esos casos. Vercel no tiene Web Analytics habilitado, por lo que no hay métricas reales de comportamiento para guiar prioridades.

- **Colecciones de inventario (9 de noviembre de 2026):** PR #232 está integrado en `main` y publicado en Vercel. “Inventario principal” conserva los artículos operativos; las colecciones personalizadas agrupan artículos estacionales u ocasionales y pueden mostrarse u ocultarse en la vista principal. La clasificación se guarda a nivel de ficha, por lo que variantes, existencias por sucursal/ubicación y movimientos permanecen juntos. El panel permite crear, renombrar, cambiar identidad, mostrar/ocultar y archivar solo colecciones vacías. El registro remoto de Supabase corresponde a `20261109174852_inventory_groups`; el nombre local se alinea con ese registro.
- **Calendario mensual y fotos de inventario (9 de noviembre de 2026):** se ajustó la densidad de publicaciones y tareas en las celdas mensuales y se trasladó el exceso al resumen del día. La galería puede añadir una imagen desde la biblioteca privada y usarla como portada, sin un selector duplicado en la ficha. La compilación, las pruebas de marketing, métricas y SKU, y 13 recorridos de navegador pasan; no requiere migración de datos.

- **Conceptos libres en POS (9 de noviembre de 2026):** se rescató del trabajo local la selección explícita entre catálogo, concepto libre por unidad y concepto libre por medidas. El concepto puede registrar su unidad (servicio, rollo, metro u otra), conserva esa unidad al editarlo y se resume junto con las cantidades del carrito; las líneas manuales no descuentan inventario. Se corrigieron la pluralización de unidades métricas y la descripción de líneas editadas. `npm run build:checked` pasa; no requiere migración.

- **Diálogos y avisos (5 de noviembre de 2026):** refinamiento aislado desde `origin/main` (`a447842`) en `codex/dialog-alert-refinement-20261105`. Las confirmaciones críticas usan efectos discretos por defecto; el aviso global ahora admite cierre manual, lectores de pantalla, tema oscuro/claro y espacio seguro móvil. Se corrigió el temporizador para que un aviso anterior no quite uno más reciente. `npm run build:checked` pasó; cambios locales sin publicación.

- **Planificación de Marketing (4 de noviembre de 2026):** las campañas agrupan publicaciones y tareas; el calendario incorpora mes con selección de varios días, semana por horas y día actual en intervalos de 30 minutos. El arrastre abre la ficha con el periodo u horario seleccionado. Las tareas mantienen su propio plazo y no reciben canal ni formato social.

- **Acceso al manual (26 de octubre de 2026):** PR #96 integró la biblioteca y sus 43 recursos estáticos. Esta corrección valida en Vercel los roles internos antes de servir `/manual-aprendizaje/fuente/*` y marca la respuesta como privada, sin caché. El contenido quedó en el historial de dos repositorios públicos; bloquear el acceso web no sanea las copias de GitHub. Seguimiento en [docs/manual-aprendizaje/README.md](docs/manual-aprendizaje/README.md).

- **Inicio y componentes (26 de octubre de 2026):** en la rama local `codex/home-components-20261026`, los seis servicios activos adoptan una composición tipo Bento adaptable. El bloque de contenido de Inicio prioriza casos de portafolio ya publicados con portada; actualmente Supabase no tiene artículos publicados, por lo que no muestra fotografías ni casos inventados. Typecheck, build, revisión responsive y navegación de una tarjeta correctos. Detalle y siguiente paso en [docs/home-components-20261026/README.md](docs/home-components-20261026/README.md). Sin publicación.

- **Caja y POS (26 de octubre de 2026):** el trigger que vincula pagos en efectivo bloquea el mismo turno que usa el cierre para calcular el esperado. Así, el pago confirma antes del arqueo o se rechaza si el turno ya se cerró; no puede quedar aplicado después con un cierre incompleto. La migración `20261026140939_cash_payment_close_lock.sql` ya está aplicada y verificada en Supabase.

- **Objetivo vigente:** mantener el sitio público, la administración y las herramientas POS en TypeScript, con componentes `.tsx` reutilizables y un sistema visual compartido. El cotizador debe mostrar precios en tiempo real para las opciones normal, con instalación y corporativo, y admitir cálculos por medidas o por cantidad.
- **Estado del código:** las páginas activas usan TSX; los `.jsx` restantes son referencias antiguas. Hay componentes y rutas compartidas, pero algunas pantallas POS siguen siendo archivos grandes y pueden dividirse por etapas.
- **Verificación del lote integrado (23 de octubre de 2026):** `npm ci --no-audit --no-fund`, `npm run build` y `git diff --check` pasan desde la combinación con el `main` actualizado. `npm run typecheck` aún reporta errores en módulos TypeScript existentes y no se presenta como verificación aprobada; el flujo de CI mantiene la compilación de producción como check hasta corregir esa deuda.
- **Corrección de tipos (23 de octubre de 2026):** `npm run typecheck` ahora pasa tras corregir estados de formularios, tipos de consultas y callbacks, referencias del inventario y atributos numéricos JSX. GitHub Actions ejecuta el chequeo de tipos y la compilación de producción en cada PR y push a `main`. Esta corrección está local y pendiente de integrar; no cambia la publicación existente.
- **Producción (23 de octubre de 2026):** Vercel CLI quedó vinculado al equipo `visual19` y al proyecto `visualcorp-suite` (`prj_pWnjaQchg77ZPR9nNAlUucVvAVJh`). Se publicó el bundle del sitio, junto con la corrección responsive del bloque «Cajero registrado» en POS. Las rutas públicas y de operaciones respondieron HTTP 200; Cotizador y POS cargaron con sesión autenticada y Supabase conectado. No se registraron ventas ni se aplicaron migraciones.
- **Integración del código:** el lote se reconstruyó sobre el `main` vigente para conservar las mejoras remotas de perfiles, CRM y compras; el public site y los flujos POS locales se reaplicaron encima. El flujo de GitHub Actions usa instalación reproducible con npm y build de producción; las migraciones de Supabase siguen separadas del despliegue web.
- **Revisión de dependencias pendientes (23 de octubre de 2026):** el diff del checkout cambia etiquetas `latest` por rangos concretos para React, Vite, React Router, Lucide y el plugin de React; el lockfile resuelve 29 actualizaciones transitivas y añade registros de dependencias opcionales del CLI de Supabase. El análisis encontró usos directos de React, React Router, Lucide, Supabase JS, Tiptap, jsPDF, `sharp` y el CLI de Supabase. Conviene conservar las dependencias usadas y revisar el manifiesto junto con su lockfile antes de integrar. Las otras copias de trabajo consultadas tienen manifiestos más antiguos; no mezclar sus lockfiles a ciegas. Las capturas mencionadas no estuvieron disponibles en el lector de archivos, así que este análisis se basó en el diff y los imports del repositorio.
- **Punto de venta (24 de octubre de 2026):** se reorganizó localmente la pantalla de caja para priorizar el formulario de venta y mostrar órdenes en espera y recientes en una columna lateral, con adaptación a móvil. Se añadieron estados vacíos para el catálogo, una alternativa a imágenes de producto rotas y mensajes que explican por qué no se puede confirmar una venta, incluido el turno de caja. Typecheck, build y `git diff --check` pasan; el cambio no está publicado.
- **Navegación del panel (24 de octubre de 2026):** se agruparon los accesos laterales por tarea, con iconos, conteos de páginas, despliegue accesible y apertura automática del grupo de la ruta activa. Los accesos y conteos se construyen después de aplicar los permisos del usuario. Escritorio y menú móvil usan el mismo agrupamiento. `npm run typecheck`, `npm run build` y `git diff --check` pasan; cambio local, sin publicar.
- **Navegación pública (24 de octubre de 2026):** se renovó localmente el menú del sitio en `src/public-site/PublicSite.tsx` y `src/public-site/public-navigation.css`: superficies oscuras opacas con contraste legible, estados activos/hover/foco, cotización destacada, paneles de Servicios y Empresa, enlace de Publicaciones en escritorio y cierre coherente al cambiar de tamaño. Se verificó en navegador a 1440×900 y 390×844; Escape cierra el panel y devuelve el foco. `npm run build:checked` pasa. Cambio local, pendiente de integrar/publicar.
- **Footer público (24 de octubre de 2026):** se rediseñó `src/public-site/PublicSite.tsx` con estilos específicos en `src/public-site/public-footer.css`: enlaces agrupados, canales directos y un único CTA de cotización, con superficies animadas y respeto por `prefers-reduced-motion`. Se tomó como referencia el brillo de Magic UI y se implementó sin añadir dependencias. Verificado a 320, 390, 768 y 1440 px sin desbordamiento horizontal; `npm run build:checked` pasa. Cambio local, pendiente de integrar/publicar.
- **Inventario y anchos de rollo (24 de octubre de 2026):** se corrigió la creación de filas sin stock que repetía variantes en todas las sucursales. Las fichas pendientes aparecen una vez con sucursal por asignar; el equipo puede asignarla antes del conteo o de registrar movimientos. La vista agrupa nombres coincidentes sin fusionar fichas, áreas, variantes ni saldos. Se preparó `supabase/migrations/20261024060604_inventory_roll_width_variants.sql` con opciones de 107, 127 y 310 cm para rollos de vinil y lona; no crea stock ni se aplicó a producción. Los placeholders solo se desactivan si no hay referencias operativas, incluido historial de costos. Cambio local, pendiente de integrar y de aplicar la migración por separado.
- **Siguiente paso:** integrar y publicar esta corrección cuando se solicite. Mantener las migraciones de Supabase como paso manual y separado.
- **Componentes visuales y paneles (24 de octubre de 2026):** se añadieron componentes reutilizables inspirados en Magic UI con Motion: transición entre rutas, progreso de lectura, spotlight, listas escalonadas, contadores y BorderBeam. Se integraron en páginas públicas, tarjetas de servicio y contenido, métricas de administración, accesos operativos e insights del inventario. El movimiento respeta `prefers-reduced-motion`; los valores monetarios no se animan. Se corrigió el filtrado de accesos y datos por permisos, el destino del acceso al catálogo y las descripciones de los módulos. `npm run build:checked` y `git diff --check` pasan. Verificado en móvil de 390 px, sin desbordamiento en Inicio, Servicios y Cómo trabajamos; movimiento reducido activado y sin errores de consola. Cambio local, no publicado.
- **Integración del Tracking de Marketing (24 de octubre de 2026):** se revisó `apps/tracking-contenido` y su SQLite local (64 publicaciones, biblioteca de artes vinculados, checklist, perfiles y resultados). Las rutas `/admin/marketing` y `/operaciones/marketing` presentan el Tracking como fuente de publicaciones, detectan si responde en este equipo y abren el calendario original en otra pestaña, manteniendo su sesión y permisos. La planificación general de la suite se conserva aparte para evitar duplicar cada publicación. Es una integración local, sin copia de la base ni sincronización con Vercel. Typecheck, compilación y `git diff --check` pasan. La pantalla final quedó tras autenticación y no se pudo revisar visualmente sin iniciar sesión. Cambio local, no publicado.

- Migración e integración de Tracking (24 de octubre de 2026): se copiaron a Supabase las publicaciones, 1.900 metadatos de biblioteca, relaciones, FODA, resumen agregado de ventas y tareas con historial; conteos y llaves foráneas se verificaron. La Suite tiene pestañas para resumen, calendario, biblioteca, estrategia, operación y resultados; permite crear y editar publicaciones según permiso, con bitácora de cambios. No se copiaron cuentas/sesiones ni archivos binarios; la SQLite original queda intacta y no hay sincronización posterior. npm run build:checked pasó. Google rechazó el inicio de sesión en esta sesión automatizada, así que el navegador no llegó a mostrar registros autenticados. Cambio local, sin publicar.

### Seguimiento operativo y traspasos de producción — 2026-10-26

- **Implementado localmente** en `codex/operations-flows-next-20261024`: la orden de producción puede vincularse a una venta confirmada y muestra el acceso a su ficha CRM; al crearla admite instrucción, área, prioridad, fecha prevista, persona responsable y siguiente paso.
- **Traspasos:** edición de responsable/área/plazo/instrucción/siguiente paso mediante una RPC atómica que valida acceso activo del responsable a la sucursal y deja evento con actor y nota. La migración `20261026140932_production_handoffs.sql` añade `next_step` y valida también asignaciones al crear órdenes. Los cambios de estado a bloqueada, calidad, lista, completada o cancelada exigen nota; el historial de estados y traspasos queda visible en cada orden.
- **Bandeja de Operaciones:** filtros Todos/Hoy/Atrasados/Bloqueados y sucursal, búsqueda sin tildes y por varios términos, carga gradual de pendientes, más prioridad para producción bloqueada y referencias del responsable y siguiente paso.
- **Caja:** arqueo ciego en la pantalla del cajero: ya no consulta ni muestra importes de pagos y movimientos para construir el esperado antes del conteo. El servidor revela esperado y diferencia al cerrar. El historial de cierres y las vistas de Finanzas conservan sus permisos actuales.
- **Verificación local:** `npm run build:checked` (TypeScript y Vite) y `git diff --check` correctos. Las migraciones `20261026140932_production_handoffs.sql` y `20261026140939_cash_payment_close_lock.sql` están aplicadas y verificadas en Supabase. No se ejecutaron RPC, escrituras de caja/producción ni conteos reales.
- **Pendiente operativo:** aceptar el nuevo recorrido con el equipo y validar permisos con una sesión real; los registros de demostración no representarían ventas ni producción reales.

### Caja: señales de estado y arqueo — 2026-10-26

- Rediseño de Flujos → Caja con estado de turno, secuencia Abrir → Contar → Conciliar, importe contado destacado, ayuda para el cierre e historial con etiquetas de cuadre. Mantiene el arqueo ciego y la interfaz responsive.
- POS incorpora acceso directo a abrir o cerrar el turno desde la pantalla de caja. La sucursal y el usuario siguen asociados al turno.
- `npm run build:checked` y `git diff --check` correctos. No se ejecutaron pagos ni cierres reales durante la verificación.

### Vista automática de códigos de barras — 2026-10-31

- Las filas del catálogo de productos y la lista de productos estándar muestran una miniatura Code 128 generada desde el SKU actual. Se carga al acercarse a pantalla y se vuelve a generar automáticamente cuando React recibe un SKU distinto.
- La ficha conserva la etiqueta PNG y la impresión en tamaños 50 × 25 mm y 60 × 30 mm. Un producto nuevo recibe el SKU al guardar y muestra la miniatura al aparecer en la lista; un borrador sin SKU lo señala como pendiente.
- Verificación local: `npm run build:checked` y `git diff --check` correctos. Cambio en `codex/barcode-auto-preview-20261031`, todavía local y sin publicar.

### Calendario operativo del inventario — 2026-11-04

- La rama local `codex/inventory-system-all-20261102` incorpora vistas mensual, semanal y agenda para conteos programados, sesiones, movimientos registrados y recepciones previstas, con filtros por inventario, sucursal, ubicación, tipo y estado.
- Los conteos guardan el alcance como líneas de variante/ubicación y su historial. Al iniciar se vinculan a la sesión física existente y se captura el saldo de referencia en ese momento; programar o iniciar no modifica existencias. La asignación de responsable es opcional y requiere miembro activo con permiso de edición de inventario.
- La migración `supabase/migrations/20261104153641_inventory_operational_calendar.sql` y la interfaz están en el worktree local. Typecheck, build y simulación SQL local de programar, reprogramar, iniciar repetidamente, completar y cancelar pasaron. La migración no está aplicada a Supabase; no se publicó ni se revisó la pantalla con una sesión autenticada.

### Indicadores y diferencias de conteo — 2026-11-05

- En `main` local, el panel cuenta registros de inventario con consumo y muestra cantidades históricas separadas por unidad. Los saldos contados en cero aparecen bajo mínimo cuando el artículo tiene un mínimo positivo configurado; los saldos sin conteo siguen aparte.
- El recorrido de conteo anticipa la diferencia frente al saldo de apertura y el detalle del calendario conserva esperado, observado y diferencia por variante y ubicación. Esa comparación no demuestra por sí sola una pérdida si hubo movimientos después de abrir la sesión.
- Verificación previa a la publicación: `npm run build:checked`, 18 pruebas enfocadas y `git diff --check` correctos. No se aplicaron migraciones ni se verificaron saldos reales con una sesión autenticada. Siguiente paso: contrastar conteos y reposición con datos operativos reales.

### Ficha de inventario guiada — 2026-11-08

- La edición abre en Identificación y organiza la ficha en cinco pasos: identificación, medidas, imágenes, sucursal/conteo y compra. Se conserva “Ver ficha completa”, se distingue el avance con información de los datos obligatorios y el pie explica qué acciones cambian existencias.
- El flujo conserva los manejadores de guardado, asignación, conteos y movimientos existentes; este cambio no agrega escrituras de stock ni migraciones.
- Verificación local: `npm run build:checked` y navegación visual con un artículo sintético a 320, 390, 768, 950, 1280 y 1366 px, sin desbordamiento horizontal. No se usaron registros reales ni se confirmó el recorrido con una sesión autenticada.
- **Corrección de navegación:** las secciones cambiadas dejaban de verse porque dependían de una animación de entrada que solo se ejecutaba una vez. Ahora el contenido permanece visible; Resumen y selector de sección se despliegan al necesitarlos, y las acciones destructivas quedan bajo “Más acciones”. Se validaron edición de medidas, galería, asignación de sucursal, datos de compra y vista completa con callbacks sintéticos. Sin persistencia ni escrituras reales.

### Encabezados de La empresa, Cómo trabajamos y Contacto — 2026-11-09

- Composición inspirada en el estudio de diseño y producción: tipografía de marca, pliegos y marcas de registro; cada portada incorpora una interacción relacionada con su contenido.
- La empresa permite explorar especialidades; el proceso comparte sus tres pasos con el detalle; Contacto enlaza a conversación, formulario y ubicación, conservando el servicio elegido en el mensaje preparado.
- Temas claro/oscuro, foco de teclado y movimiento reducido. Validación local en 60 combinaciones entre 320 y 1920 px, además de navegación, estados y enlaces. La publicación se registra en el PR de esta entrega.
- Investigación, decisiones y evidencia: [ficha de encabezados](docs/design/company-heroes-2026-11-09.md).

### Panel administrativo y navegación pública — 2026-11-09

- El inicio del panel integra buscador por tareas, filtros por área y accesos favoritos por usuario que mantienen el control de permisos. El resumen distingue los datos anteriores cuando falla la actualización.
- La navegación pública gana comportamiento accesible con teclado, cierre previsible de paneles y un umbral responsive más adecuado a portátiles.
- El panel administrativo y la navegación se validaron en un fixture local en temas claro/oscuro, con búsqueda, filtros, favoritos, aislamiento por cuenta y ocho anchos entre 320 y 1920 px. TypeScript pasa. La compilación final se detuvo por falta de memoria nativa; una compilación previa terminó antes de los ajustes finales. No se probó el panel con sesión autenticada.
- No hay migración de datos. El PR #230 publica estos cambios; investigación y límites de verificación en [ficha del panel](docs/admin-home-refinement-20261109.md).

### Inicio de Admin: accesos por perfil y métricas — 2026-11-20

- Se destacan cuatro herramientas según el orden y los permisos del perfil, en tarjetas cuadradas compactas de tres columnas en anchos habituales, dos en contenedores por debajo de 480 px y más columnas solo en escritorio amplio; la búsqueda y los favoritos conservan el catálogo completo. Las métricas incluyen tendencias reales de 14 días para ventas confirmadas y cotizaciones, agrupadas en fechas de Guayaquil y limitadas por organización, permisos y RLS.
- Tarjetas glass con brillo, animación sutil y diseño adaptable; se mantiene el tratamiento para temas claro/oscuro, movimiento y transparencia reducidos. No cambian rutas ni permisos, no se agregan dependencias o migraciones y no se altera información persistida.
- `npm run build:checked` y `git diff --check` pasan. La revisión visual autenticada confirmó ambos temas, tres columnas en 539 px y dos en espacios estrechos, sin desbordamiento visible. Investigación, decisiones y límites: [ficha del inicio](docs/admin-home-refinement-20261109.md).

### Tarjetas de publicaciones y Calendario de Marketing — 2026-11-09

- Se estructuró el módulo de marketing en 3 subpáginas (/operaciones/marketing bandeja, /operaciones/marketing/calendario cronograma y /operaciones/marketing/campanas estrategia) con enlaces dedicados y sincronización de rutas.
- Se agregó la barra de pulso mensual panorámica (vc-marketing-calendar-pulse) con métricas en tiempo real (total del mes, publicaciones vs listas, mix de formatos Reels/Carruseles/Estáticos, alertas de arte/video) y filtros rápidos por canal con contadores (Todos, Instagram, TikTok, Facebook).
- Semiótica visual completa en celdas: insignias cromáticas de red social (IG, TT, FB), iconos de formato (Film, CopyPlus, FileImage, Smartphone), checklist semiótico de 5 pasos [P][A][C][V][T] y detección de feriados locales/días sin producción con banda descriptiva.
- Verificación local: npm run typecheck y npm run build:checked completados con éxito sin errores. Paridad completa en tema claro y oscuro.

### Catálogo, calendario y abastecimiento — 2026-11-09

- El editor de tarifas del catálogo rechaza valores de cero para que coincidan con el cotizador; las modalidades vacías siguen heredando la tarifa base.
- El calendario limita sus métricas al mes y a publicaciones sociales, conserva el formato explícito en TikTok y deja confirmaciones utilizables sobre el diálogo de revisión.
- Operación permite conocer y limpiar los filtros aplicados; la tienda sincroniza `?familia=` sin perder otros parámetros ni el producto abierto.
- Compras incorpora solicitudes de materiales por sucursal y área, cotizaciones comparables, borradores de órdenes y registro de unidades rechazadas sin ingresarlas al inventario. Supabase registra las migraciones `20261109172959_purchasing_command_center_2026_11_09.sql` y `20261109173159_purchasing_command_center_fk_indexes.sql`.
- Verificación local de la integración: `npm run build:checked`, `npm run test:marketing` (14/14) y `npm run test:marketing:browser` (13 recorridos). La compilación informa el tamaño elevado de algunos paquetes, pero termina correctamente.

### Impresión de cotizaciones — 2026-11-09

- La hoja de impresión adopta una jerarquía A4 y muestra datos del cliente y proyecto, fecha y vigencia, la tarifa seleccionada, precio por unidad o por m², entrega e instalación.
- Se conservan subtotal bruto, descuento, base imponible, IVA aplicado o no aplicado, cargos, total, anticipo y saldo. Los conceptos personalizados por área usan la misma modalidad y superficie calculadas por la cotización.
- No se modifican el cálculo ni la persistencia de cotizaciones. `npm run build:checked` pasa; se revisaron PDFs sintéticos A4 de una y cuatro páginas en Chromium, sin datos de clientes. Las líneas repiten encabezado en la tabla y el resumen queda completo al final.

- **Conciliación del inventario (13 de noviembre de 2026):** se añadió filtro por archivo fuente y se confirmó en producción la cola de 749 filas pendientes (675 Visual Corp, 74 GigaPrint; 22 días). La interfaz permite revisar cada lote por sucursal; ningún dato fuente cambia saldos. Estado y siguientes prioridades en [docs/PLAN_MEJORA_INVENTARIO_POS_OPERACIONES_2026-10-22.md](docs/PLAN_MEJORA_INVENTARIO_POS_OPERACIONES_2026-10-22.md).

## Continuidad del trabajo

### Existencias de catálogo para POS y cotizaciones — actualizado 2026-11-19

- Inventario reutiliza su libro de existencias y `catalog_inventory_links` como fuente única; el panel POS/producción lista el catálogo completo y distingue físicos por unidad, servicios/bajo pedido, m² y tipos por revisar.
- Desde cada producto físico se puede vincular una ficha existente o crear una ficha física; luego admite varias variantes con talla, color, acabado, material, capacidad, modelo y otros atributos escalares. Las 29 variantes iniciales son `General`, con 5 unidades intencionales y auditoría que indica que no representan conteos reales. Las tallas y colores futuros se registrarán como variantes con su conteo físico cuando se conozca.
- Al vender en POS o convertir una cotización aprobada, un vínculo único se selecciona automáticamente y varios vínculos exigen elegir variante; el ID queda guardado en la venta. El cotizador interno muestra saldo agregado sin reservarlo. Los vínculos nuevos quedan en `MAIN` por sucursal debido a la reversión actual de ediciones/devoluciones.
- Las lonas por m² permanecen en recetas de materiales. No se asignan saldos ni vínculos automáticamente. El informe y los cuatro prompts ejecutados están en `docs/ANALISIS_CATALOGO_POS_COTIZADOR_EXISTENCIAS_2026-11-18.md`.
- En Supabase hay 29 vínculos activos para productos físicos y ninguno para los 37 productos m². La taza blanca `VC-INV-SUB-001` conserva 72 unidades y dos auditorías; no se vinculó a `PF003` porque falta confirmar equivalencia. Las migraciones `20261118191907_enforce_integer_physical_catalog_sales.sql`, `20261118191916_pos_inventory_variants.sql` y `20261118193302_catalog_physical_integer_stock_guard.sql` siguen aplicadas. La interfaz está publicada en Vercel Production desde PR #322.
- La versión 3 de la hoja `outputs/01a1ef5a-6a47-7c03-97a3-2403d8c01743/CONTEO_FISICO_CATALOGO_POS_2026-11-18_v03.xlsx` incluye los 29 SKU físicos, 13 prioritarios y 1.740 filas para capturar variantes. Deja los conteos vacíos y bloquea sumar una cantidad total junto al desglose por opciones.
- `calc_type=scale` representa precio/cotización por cantidad; los físicos `scale` pueden contarse como unidades. El POS ofrece modo por cantidad o m² tanto en productos como en servicios: hay 29 físicos por unidad, 182 servicios por cantidad y 37 por m². `npm run build:checked` pasa.
- **Actualización:** 18 de noviembre de 2026. Iteración visual de la portada pública, integrada mediante el PR [#318](https://github.com/visualcorppublicidadmarketing-gif/visualcorp/pull/318).
- **Resultado buscado:** presentar una experiencia más inmersiva con profundidad ligada al scroll y una respuesta sutil al puntero, manteniendo la identidad y los datos confirmados.
- **Versión de trabajo:** `codex/home-interactive-premium-20261118`; `src/public-site/HomePage.tsx` y `src/public-site/home-page.css`.
- **Decisiones aplicadas:** reutilizar Motion, la ilustración existente de Visualito y la paleta/tipografía actual. Se añadió parallax por capas, tilt con spring, halo para mouse y un rótulo glass; se limita el movimiento con `prefers-reduced-motion`.
- **Investigación:** [dirección, fuentes y decisiones](docs/HOME_INTERACTIVE_PREMIUM_2026-11-18.md).
- **Verificación:** `npm run typecheck`, `npm run build`, `git diff --check` y el workflow `Production build` pasan. Se revisó el hero localmente con scroll y puntero, y en anchos de laptop y móvil sin desbordamiento horizontal visible; Vercel Preview responde HTTP 200.
- **Estado:** integrado a `main` en `253293ac39b1fe70434f80034013a70afd010ab3`; Vercel Production quedó `Ready` y responde HTTP 200 en [visualcorp-suite.vercel.app](https://visualcorp-suite.vercel.app/). Sin dependencias nuevas ni cambios de datos.
- **Siguiente acción:** valorar si se extiende este lenguaje visual a las demás páginas públicas.

- **Actualización:** 16 de noviembre de 2026. Mejora local del catálogo de operaciones y del POS.
- **Resultado buscado:** gestionar artículos y servicios configurables en una sola fuente de catálogo, con escritura reservada a propietarios y administradores; seleccionar paquetes de servicios en el POS.
- **Versión de trabajo:** cambios en `src/pages/admin/CatalogPage.tsx`, `src/pages/admin/StandardCustomProducts.tsx`, `src/pages/admin/ServiceCatalog.tsx`, `src/pages/pos/CheckoutWorkspace.tsx` y `src/app/workspace.tsx`.
- **Decisiones confirmadas:** el usuario pidió paquetes de logos de $30 (Básico), $100 (Completo), $500 (Universo Visual) y $10 por cambio adicional. No indicó tarifas para publicidad digital. Los precios indicados se guardan en una plantilla de logo en borrador; publicidad digital permanece sin precio y sin publicar.
- **Correcciones aplicadas:** vistas y tarjetas de servicios, ficha editable con brief/entregables/condiciones/paquetes, selector de servicios en POS, cargo automático de cambios de logo en una línea separada, y políticas de escritura RLS/storage limitadas a owner/admin. La migración local `supabase/migrations/20261116153106_catalog_services_admin_only.sql` amplía tipos de producto, ajusta la lectura pública necesaria y crea plantillas en borrador.
- **Pendientes:** revisión del alcance contractual, entregables y tiempos con administración; definir tarifas/paquetes de publicidad digital. La migración aún no está aplicada a Supabase y estos cambios no se han publicado.
- **Revisión y aprobación:** typecheck y build local pasan; no se realizó una venta ni se comprobó con una sesión autenticada. Sin aprobación de publicación en esta solicitud.
- **Siguiente acción:** aplicar la migración de forma controlada y publicar cuando se solicite.


### Corrección de imagen al cambiar de artículo en Estudio Mockup · 2026-11-24

- **Estado:** correcciones locales en `codex/fix-product-image-selection-20261124`, basada en `origin/main` (`396eb4a`); pendiente de PR y despliegue.
- **Hallazgos:** al cargar otra foto base el lienzo podía renderizar la imagen anterior; un estado sin URL podía causar una excepción; y todas las bases compartían las mismas capas, así que el diseño de un artículo aparecía sobre otro.
- **Correcciones:** la imagen del lienzo queda ligada a su URL activa y el estado nulo se gestiona sin excepción. El lienzo y el visor 3D se remontan por ID y URL de imagen al cambiar de producto; las texturas asíncronas también quedan etiquetadas por ID, evitando reutilizar el render del artículo anterior. Cada producto recuerda sus propias capas y apariencia; una foto de producto nueva inicia una composición limpia. Se limita el diseño a 80 capas y las cargas de imagen a 24 megapíxeles, además del máximo existente de 12 MB. El cambio de base se bloquea mientras se exporta y el guardado serializa una instantánea coherente. Un borrador se guarda automáticamente en IndexedDB por ruta y puede recuperarse o descartarse de forma explícita; `.vcdesign.json` sigue disponible como archivo portable. Se añadieron flechas, Inicio y Fin a las pestañas accesibles del inspector. El visor libera geometrías, materiales y texturas al reemplazar modelos; se retiró `.gltf` de la carga porque sus recursos externos no se empaquetan y el archivo aislado no es confiable. Las áreas siguen identificadas como referenciales; falta un modelo persistente de varias vistas y zonas.
- **Verificación:** `npm run build:checked`, interacción manual en navegador local (añadir una capa, cambiar de gorra a taza y volver, verificar el borrador por artículo y navegar el inspector con flecha derecha), revisión visual y consola sin errores; `git diff --check` pasa. El ciclo de recuperación IndexedDB no se comprobó manualmente. No se desplegó.
- **Fuente:** `src/public-site/tools/product-design/ProductDesignCanvas.tsx`.

### Mockups blancos frontales del Estudio Mockup · 2026-11-24

- **Solicitud:** renders realistas de frente para los once artículos, base blanca con cambio de color disponible y zonas de impresión alineadas. La gorra debe ser trucker con malla atrás/laterales y diseño solo en el panel frontal.
- **Aplicado:** 11 PNG RGBA transparentes en `public/images/catalog-products/frontal-blanco-2026-11-24/`; conectados al lienzo 2D y a la vista 3D. Esta compone el render frontal con las capas y el color actuales y lo integra sobre el modelo de escena; el encuadre inicial es frontal y conserva controles para girar. Los archivos del usuario cargados como modelos 3D mantienen su proyección UV/decal. El blanco queda como color inicial y se mantienen las muestras de color. La zona de la gorra termina antes de la visera.
- **Investigación UI:** Magic UI no devolvió un patrón de personalización pertinente; shadcn no tiene registros configurados; HeroUI ColorSwatchPicker coincide funcionalmente, pero el editor actual ya ofrece esa interacción y migrarla añadiría otra integración sin mejorar estos mockups. Se conservó React/CSS existente y no se añadieron dependencias.
- **Verificación:** los 11 PNG son 1254×1254 RGBA con canal alfa; `npm run build:checked` y `git diff --check` pasan. Las imágenes son referencias de diseño, no especificaciones de fabricación. No se desplegó.


## Vistas compartidas de producción

Coordinación y las áreas de Asesoría, Diseño, Impresión, Sublimación, Corte láser y Taller usan `ProductionQueueViews` para Resumen, Tarjetas, Lista, Tabla, Iconos, Kanban, Día, Semana y Mes. La preferencia se guarda en el navegador y se comparte al navegar entre áreas. El parámetro `view` de la URL tiene prioridad. Los controles permanecen disponibles cuando la cola está vacía.

Para verificar los modos con API simulada ejecuta `node scripts/test-production-design-sync.mjs --views` y agrega `--populated` para probar con trabajos.
