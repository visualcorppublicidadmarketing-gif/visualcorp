# Acceso rápido y cobro directo en POS — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reducir pasos al elegir artículos favoritos y pasar de un carrito sencillo a la revisión de pago.

**Architecture:** Añadir la barra y el botón en el `CheckoutWorkspace` existente, reusando `chooseCartProduct` y `continueToPayment`. Extraer selección de favoritos y prellenado del pago a funciones puras probables con fixtures reales; revisar el CSS responsive sin cambiar RPC ni recuperación durable.

**Tech Stack:** React 19, TypeScript, CSS existente y pruebas `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-10-pos-quick-sale.md`

## Global Constraints

- Mostrar todos los favoritos utilizables del catálogo; solo sin favoritos, usar como máximo los primeros seis con `confirmed || published`.
- Los accesos priorizan favoritos de producto/servicio del catálogo; sin coincidencias favoritas, toman seis productos confirmados, excluyendo servicios. Llaman a `chooseCartProduct(product)` y conservan selección de modo y foco.
- «Ir directo a cobrar» requiere `cart.length >= 1` y `!fulfillment.installationRequired`; conserva `continueToPayment()` y escribe `activeTotal.toFixed(2)` en el primer pago solo si está vacío.
- El botón directo se deshabilita en `pendingSaleRecoveryMode` para no modificar datos de una recuperación durable pendiente.
- El acceso rápido debe envolver botones, restringir hijos a `min-width: 0` y `max-width: 100%`, y evitar scroll horizontal.
- No alterar firmas RPC, payloads ni recuperación durable; no agregar dependencias.
- Ejecutar `node --experimental-strip-types --test scripts/test-pos-quick-sale.mjs`, `npm run test:pos-recovery` y `npm run build:checked`.

## Review Focus

- IDs favoritos obsoletos o fuera del catálogo: se usa el respaldo confirmado, no botones vacíos.
- Catálogo sin favoritos: se muestran exactamente hasta seis elementos confirmados y se ignoran los no confirmados.
- Varias favoritas y nombres largos: los botones envuelven texto y no ensanchan el panel.
- Pago principal vacío frente a monto ya capturado: se prellena únicamente el primer caso y se conservan los demás pagos.
- Detalles de trabajo pendientes sin instalación: la acción respeta `continueToPayment()` y no salta validaciones de material o ubicación.

---

### Task 1: Acceso rápido y paso directo a pago

**Files:**
- Modify: `src/pages/pos/CheckoutWorkspace.tsx`
- Modify: `src/pages/pos/checkout-workspace.css`
- Create: `src/lib/posQuickSale.ts`
- Create: `scripts/test-pos-quick-sale.mjs`

**Interfaces:**
- Consume `favoriteIds`, `data.catalog`, `chooseCartProduct(product)`, `continueToPayment()`, `payments`, `setPayments`, `activeTotal`, `cart` y `fulfillment.installationRequired` existentes.
- No produce interfaces públicas ni cambia interfaces RPC.

- [x] **Step 1: Escribir pruebas de comportamiento fallidas** en `scripts/test-pos-quick-sale.mjs` con `node:test` e importar las funciones reales de `src/lib/posQuickSale.ts`. Probar con fixtures literales: (1) seleccionar favoritos presentes en el catálogo aunque no estén confirmados y descartar IDs obsoletos; (2) si no hay favorito presente, excluir servicios/no confirmados y devolver exactamente los primeros seis artículos confirmados en orden; (3) rellenar el monto vacío del primer pago como `23.40`, conservando método/referencia/notas y el resto de pagos; (4) preservar un monto principal ya capturado, incluido `0.00`.
- [x] **Step 2: Ejecutar el contrato y comprobar que falla**.

  Run: `node --experimental-strip-types --test scripts/test-pos-quick-sale.mjs`

  Expected: FAIL con aserciones de exportación/comportamiento porque `src/lib/posQuickSale.ts` aún no existe.
- [x] **Step 3: Implementar las funciones puras** en `src/lib/posQuickSale.ts`: `selectPOSQuickAccessItems<T extends { id: string; confirmed?: boolean; published?: boolean }>(catalog: readonly T[], favoriteIds: ReadonlySet<string>, isService: (item: T) => boolean): T[]` y `prefillPrimaryPaymentAmount<T extends { amount: string }>(payments: readonly T[], exactTotal: number): T[]`. Preservar el orden del catálogo; el respaldo excluye servicios; el monto se formatea con dos decimales.
- [x] **Step 4: Implementar el acceso rápido** en `CheckoutWorkspace.tsx`: usar `selectPOSQuickAccessItems`, renderizar botones nativos compactos encima de `POSProductSearch`; cada botón muestra nombre y modalidad/servicio y activa `chooseCartProduct(product)`.
- [x] **Step 5: Estilizar la barra** en `checkout-workspace.css` con tokens existentes, `flex-wrap`, `min-width: 0`, ancho máximo limitado y texto que pueda partirse; no añadir carrusel ni dependencia.
- [x] **Step 6: Implementar «Ir directo a cobrar»** en el resumen del carrito: mostrarlo con al menos un artículo y sin instalación; dentro de su manejador, actualizar por estado funcional con `prefillPrimaryPaymentAmount(current, activeTotal)` y llamar `continueToPayment()` para conservar validaciones.
- [x] **Step 7: Ejecutar las pruebas de comportamiento y comprobar que pasan**.

  Run: `node --experimental-strip-types --test scripts/test-pos-quick-sale.mjs`

  Expected: PASS para selección, respaldo y prellenado no destructivo.
- [x] **Step 8: Revisar la barra en dos anchos de pantalla** con el fixture Playwright temporal de `.superpowers/sdd/2026-12-10-pos-quick-sale/layout-check.mjs`, que carga el CSS real del POS y ocho mini tarjetas con nombres largos.

  Run: `node .superpowers/sdd/2026-12-10-pos-quick-sale/layout-check.mjs`

  Expected: en 1280 px y 390 px `document.documentElement.scrollWidth === window.innerWidth` y ni barra ni lista tienen overflow interno.
- [x] **Step 9: Ejecutar las verificaciones solicitadas**.

  Run: `npm run test:pos-recovery && npm run build:checked`

  Expected: ambas terminan con código 0; no se modifican funciones ni firmas RPC.
- [x] **Step 10: Crear un commit local del entregable verificado** para que la revisión independiente tenga un rango `origin/main..HEAD` reproducible.

  Run: `git add docs/superpowers/plans/2026-12-10-pos-quick-sale.md docs/superpowers/specs/2026-12-10-pos-quick-sale.md scripts/test-pos-quick-sale.mjs src/lib/posQuickSale.ts src/pages/pos/CheckoutWorkspace.tsx src/pages/pos/checkout-workspace.css; git commit -m "feat(pos): add quick product access and direct payment"`

  Expected: un commit local sobre `codex/pos-quick-sale-20261210`; sin push ni merge.
