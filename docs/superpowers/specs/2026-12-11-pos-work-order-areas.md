# Selector compacto de áreas de producción en POS

**Fecha:** 2026-12-11
**Estado:** Aprobado para implementación por instrucción del usuario «haz todo aquello».
**Alcance:** Selector de áreas en la Orden de Trabajo General del POS.

## Objetivo

Reducir la altura visual de la orden de trabajo plegando inicialmente las áreas y conservando un resumen legible de la selección.

## Comportamiento

- Mantener las tres plantillas rápidas actuales y su efecto sobre las áreas seleccionadas.
- Mostrar inicialmente las áreas de producción en un details/summary nativo cerrado.
- Mostrar el número y los nombres seleccionados; indicar claramente el estado vacío.
- Al abrir, presentar las seis áreas en dos columnas y pasar a una en pantallas estrechas.
- Mantener visibles los datos condicionales de Estructura e Instalación aunque se cierre la lista.
- Conservar sincronización de Instalación con fulfillment.installationRequired.

## Responsive y accesibilidad

- No introducir dependencias.
- Usar casillas nativas, controles por teclado y foco visible.
- No provocar overflow horizontal a 950 px de contenido útil ni a 390 px.
- Respetar el tema claro/oscuro, los tokens de POS y movimiento reducido.

## Límites

No cambiar guardado, cobros, rutas, permisos, esquema, tablas ni RPC.

## Catálogos de interfaz consultados

- Magic UI MCP: las coincidencias no correspondían a un selector compacto de áreas.
- shadcn: se revisaron documentación de Checkbox y Toggle Group; el MCP no halló registros configurados en este proyecto.
- HeroUI v3: se revisaron Accordion, Checkbox, Chip y ToggleButton; la librería React no es dependencia actual.
- Decisión: usar elementos HTML nativos y tokens existentes, sin instalar paquetes.

## Fuentes

- src/pages/pos/CheckoutWorkspace.tsx y src/pages/pos/pos-fulfillment.css en la rama de trabajo desde origin/main.
- Propuesta anterior del 2026-12-11, aprobada para implementación por la instrucción «haz todo aquello».
