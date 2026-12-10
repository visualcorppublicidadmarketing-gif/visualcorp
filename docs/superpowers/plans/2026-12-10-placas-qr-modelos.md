# Placas QR 3D: correcciones y modelos

**Objetivo:** mostrar el QR actual inmediatamente, hacer visibles los modelos y ofrecer acabados, grabado y fondos editables.
**Arquitectura:** conservar el componente compartido y el motor Three.js existente; la vista provisional no sustituye la comprobación obligatoria para añadir o exportar QR. Mantener SVG y JSON compatibles.
**Tecnología:** React, TypeScript, Three.js y SVG sin dependencias nuevas.

- [ ] Corregir vista previa del QR actual y explicar su estado de comprobación.
- [ ] Mostrar un catálogo visual accesible de siluetas y ampliar las opciones de acrílico, grabado y fondos.
- [ ] Persistir configuraciones, conservar proyectos antiguos y exportar el arte con el fondo seleccionado.
- [ ] Comprobar interacciones, escala SVG, compilación y funcionamiento responsive.
