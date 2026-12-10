# Diseño: acceso rápido y cobro directo en POS

## Objetivo

Reducir pasos al armar y cobrar una orden del POS sin cambiar el flujo de recuperación durable ni las RPC existentes.

## Comportamiento

- En la entrada de catálogo, encima del buscador, mostrar una sección compacta «Acceso rápido» con botones nativos de densidad tipo chip y jerarquía visual de mini tarjeta, sin imágenes. Cada botón identifica el nombre y el tipo: producto por unidad, producto por m² o servicio.
- Priorizar los productos o servicios del catálogo cuyos IDs están en `favoriteIds`. Si no hay favoritos utilizables, mostrar como máximo los primeros seis productos confirmados (`confirmed || published`), excluyendo servicios.
- Al activar un botón con clic o teclado, llamar a `chooseCartProduct(product)` para mantener el mismo modo, selección y movimiento de foco que el buscador. No interceptar ni sustituir el flujo de escaneo de códigos.
- En el resumen del carrito, cuando `cart.length >= 1` y `fulfillment.installationRequired` es falso, mostrar el botón secundario «Ir directo a cobrar».
- Ese botón conserva las validaciones de `continueToPayment()`, pasa a la etapa `payment` cuando están satisfechas y rellena el monto de la primera forma de pago con `activeTotal.toFixed(2)` solo si su monto está vacío. Conserva método, referencias, notas, otros pagos y `chargeNow`; queda deshabilitado mientras haya recuperación durable pendiente.

## Interfaz y límites

- Mantener la interfaz en `CheckoutWorkspace.tsx` y `checkout-workspace.css`; extraer solo las derivaciones puras de selección y prellenado a `src/lib/posQuickSale.ts` para probar su comportamiento real.
- Construir la barra con `flex-wrap: wrap`, `min-width: 0` y ancho máximo del contenedor; los nombres largos pueden partirse y no deben causar scroll horizontal en escritorio estrecho ni móvil.
- Reutilizar botones nativos y tokens/clases existentes. No añadir dependencias ni alterar firmas RPC, payloads ni lógica de recuperación durable.
- «Ir directo a cobrar» solo abre revisión de pago; no confirma la venta ni sustituye «Cobro exprés».

## Verificación

- Pruebas unitarias con fixtures reales para la derivación de accesos rápidos y el prellenado no destructivo.
- Revisar el envolvimiento y el ancho de la barra en 1280 px con la barra lateral abierta y 390 px en móvil, con `document.documentElement.scrollWidth === window.innerWidth`.
- Ejecutar `npm run test:pos-recovery` y `npm run build:checked`.
