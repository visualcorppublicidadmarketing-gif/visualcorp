# Auditoría de rutas de producción

## Resultado

El catálogo publicado tenía 187 productos y 25 rutas explícitas. Se añadieron 62 rutas a productos cuyo nombre identifica el proceso. Quedan 100 productos por definir, 93 sin ruta y 7 enviados a revisión de Asesoría. No se modificaron rutas existentes ni órdenes abiertas.

| Rutas nuevas | Productos |
| --- | ---: |
| Imprenta y papelería | 21 |
| Sublimación | 4 |
| Impresión de lona o vinil | 9 |
| Vinil sobre sustrato rígido | 8 |
| DTF textil | 6 |
| Diseño de identidad | 4 |
| Entrega directa de accesorios | 8 |
| Impresión con encuadernación | 1 |
| Recuerdo de acrílico con foto | 1 |
| **Total** | **62** |

Las migraciones se aplicaron en Supabase como `complete_obvious_production_routes`, `align_route_workshop_gates` y `route_ambiguous_products_to_review`. La segunda alinea la etapa final de los tres flujos nuevos con los controles de Taller. La tercera evita que la inferencia histórica del POS atribuya una técnica incorrecta a siete productos ambiguos de familias mixtas.

## Criterios

- DTF textil incluye preparación, impresión y transferencia al textil. DTF sobre objetos requiere identificar la técnica y queda pendiente.
- El vinil aplicado a un rígido incluye impresión y aplicación en Taller. Un sustrato vendido sin acabado explícito queda pendiente.
- La papelería con anillado explícito incluye encuadernación.
- Las familias mixtas, como Souvenirs y Ropa y Textiles, necesitan rutas por producto cuando cambian las técnicas. Los nombres de campaña, la escala de precios y el material por sí solos no identifican el proceso.
- Una ruta de entrega directa se reserva para accesorios identificados. No se deduce que un producto personalizado sea de entrega directa.
- Se conserva la aprobación de arte y la condición de anticipo según las reglas existentes.

## Cambios de aplicación preparados

El asistente propone únicamente procesos identificables, muestra los productos pendientes y evita seleccionar reglas de familia por defecto. Las sugerencias de familia requieren coincidencia de todos sus miembros. POS y cotizaciones usan rutas explícitas de producto o familia, sin convertir coincidencias históricas en rutas efectivas. La pantalla limita la edición a productos del catálogo que admite la clave de ruta. POS muestra material y acabado para los flujos nuevos.

Esta primera fase se integró en la publicación del PR 560. La ampliación posterior se documenta en el informe complementario.

## Fuentes técnicas

- [Epson, flujo DTF](https://epson.com/dtg-dtf-printers-for-makers)
- [Mimaki, sublimación por transferencia y directa](https://www.mimakieurope.com/products/textiel-printers/sublimation-category/)
- [3M, aplicación sobre sustratos](https://multimedia.3m.com/mws/media/2419569O/3m-instruction-bulletin-application-general-installation-techniques-ra-pdf.pdf)
- [CIP4, flujos de impresión](https://www.cip4.org/files/cip4-2022/Documents/Workflow%20Automation/Books/JDF%20Workflow.pdf)

Las fuentes describen procesos generales. La asignación concreta usa el nombre del catálogo y las plantillas existentes de Visual Corp. No establece parámetros de máquinas ni certifica materiales.

## Verificación

Se consultó la cobertura antes y después en Supabase. Se comprobaron las claves finales y los campos requeridos de las tres plantillas nuevas. La compilación con tipos y las pruebas de reglas y del asistente con API simulada verifican el código local.
