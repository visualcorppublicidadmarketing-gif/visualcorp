# Cursor global

El cursor decorativo se monta en la raíz de la aplicación. Los enlaces muestran
«Visual Corp», las imágenes y videos muestran su etiqueta, y las acciones
generales producen una onda. Las acciones reconocidas incluyen copiar, descargar,
editar, ampliar, guardar, duplicar y eliminar.

Las dos frases se distribuyen sobre arcos simétricos. Cada letra conserva su
posición y tiene una entrada escalonada. El anillo interior usa el degradado de
Visual Corp en todos los estados.

## Color

La adaptación web usa los componentes RGB nominales observados en
`VISUAL REFRESH/LOGO VISUALCORP.ai`, documentados en
`VISUAL REFRESH/GUIA_DISENO_2026-10/Control/LECTURA_MAESTROS.json`.
El maestro usa un perfil ICC. Los valores CSS son una adaptación para pantalla
y no certifican equivalencia de impresión.

## Integración

El cursor detecta enlaces de descarga y de nueva pestaña mediante sus atributos.
Para indicar una acción específica se puede usar `data-cursor-intent` con una
clave de `cursorLabels`. `data-native-cursor` conserva el cursor del navegador.

Las entradas, el arrastre, el movimiento reducido, los colores forzados y los
dispositivos táctiles conservan el cursor nativo. Cuando el navegador admite
diálogos modales, el cursor se monta en la capa del diálogo. Los navegadores sin
esa capacidad conservan el cursor nativo dentro de los diálogos abiertos.
