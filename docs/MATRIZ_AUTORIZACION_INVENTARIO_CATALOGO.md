# Matriz de autorización de Inventario y Catálogo

Preparar dos sucursales A y B, un producto publicado con stock y receta activa en ambas, un borrador y un costo de inventario. Asignar a cada cuenta de prueba un perfil activo. Ejecutar las comprobaciones de escritura en una base de pruebas con registros descartables.

| Perfil de prueba | Navegación y pantalla | Resultado esperado en Supabase |
| --- | --- | --- |
| Sin permisos, incluido un administrador base de prueba | Inventario y Catálogo ocultos. Acceso directo denegado. | Sin filas de las tablas internas o sin permiso de lectura. Escrituras denegadas. |
| Inventario, solo `view` en A | Puede consultar stock y movimientos de A. Acciones de escritura y costos ocultos. | Stock, movimientos y ubicaciones limitados a A. Ajustes y transferencias denegados. |
| Inventario, `view` y `edit` en A | Puede ajustar, ingresar y retirar stock de A. Los controles de transferencia solo ofrecen destinos editables. | Cambios de stock en A permitidos. Operaciones sobre B y transferencias a B denegadas hasta conceder la autorización correspondiente. |
| Inventario con acceso a costos en A | Los costos aparecen en A con `view_costs` y su permiso base. | Costos de variantes autorizadas. La edición de costos compartidos requiere los permisos de costos en toda la organización. |
| Catálogo, solo `view` | Puede abrir el catálogo interno y consultar borradores. Formularios y eliminación deshabilitados. | Consulta interna permitida. Cambios de productos, recetas y precios denegados. |
| Catálogo, `view` y `edit` en toda la organización | Puede crear y editar fichas. Las tarifas requieren permiso adicional. | Cambios de ficha permitidos. Cambios de tarifas y eliminación denegados. |
| Catálogo, `view` y `edit_prices` en toda la organización | Puede modificar precios y escalas. | Cambios de precio permitidos. Cambios de ficha, publicación y eliminación denegados. |
| Catálogo y/o Inventario con `delete_records` | Las acciones de archivo o eliminación aplicables aparecen con el alcance correspondiente. | Se aplica el permiso de eliminación y las restricciones de integridad de cada registro. Los movimientos históricos conservan su protección. |
| POS o Cotizador en A sin `inventory.view` ni `catalog_admin.view` | Puede usar productos publicados, tarifas y disponibilidad en A. Inventario y Catálogo ocultos. | Consulta comercial limitada a A, sin borradores, costos ni movimientos. La consulta comercial de B se deniega. |

## Cambio de permisos durante la sesión

1. Guardar el perfil en Equipo y asignarlo a la cuenta en A. Verificar la navegación y el acceso por URL.
2. Revocar la consulta durante una sesión abierta. Confirmar que la siguiente consulta a Supabase aplica el nuevo permiso y que la interfaz se actualiza al refrescar el acceso. Revisar que el inventario remoto no quede guardado en el almacenamiento local.
3. Cambiar de A a B en POS y Cotizador con una cuenta autorizada en las dos sucursales. La disponibilidad anterior debe desaparecer mientras se consulta la nueva sucursal.
4. Probar un producto sin conteo, otro con varias variantes y otro con receta que exige cantidad real. Confirmar que se muestran los estados correctos y que POS sigue validando stock al guardar.
5. Consultar el catálogo público sin sesión y verificar que únicamente presenta la proyección publicada.

## Prueba de interfaz

Ejecutar `node scripts/test-inventory-catalog-ui.mjs` desde la raíz de la Suite. Usa una compilación local y respuestas simuladas de Supabase para comprobar que POS y Cotizador consultan su sucursal, que las rutas internas rechazan al perfil comercial y aceptan un perfil autorizado, y que los datos privados no se precargan ni se conservan en el navegador.

El recorrido automatizado ejecutado cubre `/operaciones/inventario`, `/operaciones/catalogo`, servicios y Equipo con el perfil autorizado en temas claro y oscuro, POS y Cotizador con perfil comercial y sucursal autorizada, disponibilidad de 7 unidades, ausencia de peticiones directas a tablas internas y anchos de 390, 768, 1280 y 1366 px.

Ejecutar también `node scripts/test-inventory-catalog-theme.mjs`. Comprueba contraste WCAG AA de textos y los cinco gradientes de movimiento en ambos temas, selección activa, foco de teclado, overflow a 390 px y que `InventoryLocations.tsx` importe su hoja de estilos.

## Prueba de base de datos

Ejecutar `node scripts/test-inventory-catalog-rls.mjs`. Usa PGlite con un esquema de prueba que aplica la migración dos veces y comprueba los permisos con perfiles distintos. La matriz incluye comprobaciones adicionales para el entorno integrado de Supabase.

El fixture automatizado ejecutado cubre: sin permiso, Inventario de solo lectura en A, Inventario con edición en A (y denegación en B), Catálogo de solo lectura, edición de ficha sin precios, edición independiente de precios, consulta y edición separadas de costos, recetas por sucursal, eliminación restringida, bypass falsificado, permisos explícitos del propietario y vista pública de productos publicados.

También comprueba que las plantillas `asesoras`, `coordinador_ventas` y `personal_taller` ya no habilitan `inventory.view`, y que `asesoras` y `coordinador_ventas` no habilitan `catalog_admin.view`. Como los productos y tarifas son registros compartidos por toda la organización, su edición requiere un permiso de catálogo asignado a nivel de organización; el inventario operativo sí se limita por sucursal.

Las filas de movimientos, transferencias y la asignación interactiva de perfiles deben confirmarse además en una instancia Supabase de pruebas con dos sucursales; PGlite no sustituye esa verificación de integración.
