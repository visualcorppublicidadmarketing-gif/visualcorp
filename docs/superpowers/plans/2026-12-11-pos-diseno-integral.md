# POS unificado: diseño integral Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-subagent-driven-development or superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mejorar visualmente el POS en claro, oscuro, móvil y escritorio sin alterar su comportamiento comercial.

**Architecture:** Mantener CheckoutWorkspace como flujo compartido y sus componentes actuales; aplicar tokens y estilos al módulo POS. Cambiar semántica únicamente donde sea necesaria para comunicar etapas y cambios de carrito; evitar duplicar superficies y dependencias.

**Tech Stack:** React, TypeScript, Vite, CSS existente, Node y navegador Chromium.

**Spec:** `docs/superpowers/specs/2026-12-11-pos-diseno-integral.md`

## Global Constraints

- Sin cambios de firmas RPC, migraciones, permisos, rutas ni cálculos.
- No tocar cambios locales del checkout principal; trabajar en el worktree aislado desde origin/main.
- Ambos temas, 320–1920 px, 950 px útiles con sidebar, safe-area y movimiento reducido.
- Preservar búsqueda, lector, carrito, pagos, instalación y recuperación durable.
- No afirmar verificación de APK sin contenedor y dispositivo identificados.

## Review Focus

- Nombres largos y zoom 200% no ocultan acciones ni desbordan el documento (tarea 2).
- Teclado virtual y safe-area no cubren inputs ni cobro (tarea 3).
- Lector SKU, Enter y recuperación no pierden foco ni estado (tarea 4).
- Estado activo y error son distinguibles en ambos temas sin depender solo del color (tareas 1 y 4).
- Movimiento reducido no retrasa acciones ni anima importes (tarea 1).

### Task 1: Lenguaje visual y etapas

**Files:** Modify `src/pages/pos/checkout-workspace.css`, `src/pages/pos/CheckoutWorkspace.tsx`; test `scripts/test-pos-design-accessibility.mjs`.

**Interfaces:** Consume tokens `--pos-*` y clases `.pos-checkout-step`; produce estados visuales y `aria-current="step"` para la etapa actual.

- [ ] Crear prueba que exija una única etapa actual, estilos de foco y movimiento reducido; ejecutar y observar fallo.
- [ ] Mejorar jerarquía, superficies claro/oscuro y etapas con textos secundarios ≥12 px; estados completos y activos diferenciados por forma/texto además de color; transiciones 120–180 ms.
- [ ] Ejecutar `node --test scripts/test-pos-design-accessibility.mjs`; esperar PASS. Comprobar contraste efectivo ≥4.5:1 para texto normal y ≥3:1 para indicadores.
- [ ] Commit de tarea.

### Task 2: Catálogo y acceso rápido

**Files:** Modify `src/pages/pos/checkout-workspace.css`, `src/pages/pos/components/POSProductSearch.tsx` si la semántica lo requiere; test `scripts/test-pos-design-layout.mjs`.

**Interfaces:** Consume `.pos-quick-access-*` y tarjetas existentes; preserva `chooseCartProduct` y búsqueda universal.

- [ ] Crear prueba de nombres largos, controles ≥44 px y ausencia de overflow a 320, 390, 768, 950 útiles y 1280 px; observar fallo inicial.
- [ ] Dar legibilidad al catálogo y favoritos (nombres ≥13 px, metadatos ≥12 px), mantener wrapping y foco visible; consolidar reglas posteriores en lugar de depender de overrides contradictorios.
- [ ] Ejecutar `node --test scripts/test-pos-design-layout.mjs scripts/test-pos-universal-search.mjs scripts/test-pos-quick-sale.mjs`; esperar PASS.
- [ ] Commit de tarea.

### Task 3: Resumen y móvil

**Files:** Modify `src/pages/pos/checkout-workspace.css`, `src/pages/pos/CheckoutWorkspace.tsx` solo si es necesario; ampliar `scripts/test-pos-design-layout.mjs`.

**Interfaces:** Consume sheet y resumen actuales; conserva botones y validaciones del flujo.

- [ ] Añadir prueba de safe-area, acciones visibles, scroll interno del sheet y controles ≥44 px en 320/390 px y orientación horizontal; observar fallo.
- [ ] Afinar resumen y sheet en una columna; reservar espacio para barra fija, mantener contenido accesible con teclado virtual y respetar `env(safe-area-inset-bottom)`.
- [ ] Ejecutar `node --test scripts/test-pos-design-layout.mjs scripts/test-pos-work-order-areas-layout.mjs`; esperar PASS. Inspeccionar manualmente ambos temas, móvil y escritorio.
- [ ] Commit de tarea.

### Task 4: Integridad y revisión final

**Files:** Tests existentes y evidencia de navegador; no cambiar datos de producción.

**Interfaces:** Consume UI de tareas 1–3 y los flujos comerciales existentes.

- [ ] Verificar teclado/foco, SKU y Enter, carrito, instalación, cotización, recuperación y alertas con datos de prueba locales; no confirmar ventas reales.
- [ ] Ejecutar `node --experimental-strip-types --test scripts/test-unified-pos-quote.mjs scripts/test-commercial-handoff.mjs scripts/test-pos-quick-sale.mjs scripts/test-pos-universal-search.mjs scripts/test-pos-work-order-areas.mjs scripts/test-pos-work-order-areas-layout.mjs`.
- [ ] Ejecutar `npm run test:pos-recovery`, `npm run test:cash-session-integrity`, `npm run test:admin-route-integrity`, `npm run validate:admin-routes` y `npm run build:checked`; todos deben terminar en éxito.
- [ ] Revisar en 320, 390, 768, 950 útiles, 1280, 1366 y 1920 px, ambos temas, sidebar abierto/cerrado, zoom 200% y movimiento reducido. Registrar capturas y `scrollWidth <= clientWidth`.
- [ ] Revisar PWA en navegador Android o emulación; probar APK/WebView solo si se identifica su contenedor. No presentar emulación como prueba de dispositivo físico.
- [ ] Solicitar revisión independiente de toda la rama y resolver hallazgos importantes; registrar límites y actualizar continuidad y contexto.
