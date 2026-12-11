# Plan de implementación de la presentación pública

**Objetivo**
Renovar Inicio, Tienda y las portadas institucionales con un lenguaje visual compartido.

**Arquitectura**
Se modifican los módulos que ya sirven cada ruta y se reutiliza la portada institucional compartida. React, Motion y CSS de la Suite cubren el trabajo.

**Diseño**
`docs/superpowers/specs/2026-12-11-presentacion-publica-design.md`

## Tareas

- [x] Inicio. `HomeFilm.tsx` y `home-film.css` concentran el tratamiento de película y accesos. `HomePage.tsx` y `home-page.css` alojan el orientador. Probar los enlaces y abrir el orientador con teclado.
- [x] Tienda. `StoreCinemaHero.tsx` y `store-cinema.css` concentran la portada. `ShowcasePages.tsx` y `storefront.css` alojan catálogo y filtros. Probar salto al catálogo, búsqueda, estado vacío y retorno.
- [x] Portadas institucionales. `company-heroes.css` aplica el acento y la entrada a las tres variantes. Probar anclas, controles, tema claro y movimiento reducido.
- [x] Integración. Ejecutar `npm run build:checked`, `npm run test:storefront`, `git diff --check` y un recorrido Chromium en 320, 390, 768, 1280 y 1440 px.
