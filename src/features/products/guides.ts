// Referencias generales: https://helpx.adobe.com/indesign/desktop/print/page-set-up-and-printer-marks/print-bleed-and-slug-areas.html
// https://help.printful.com/hc/en-us/articles/50264019148177-How-should-I-prepare-my-print-file-for-the-best-results
// https://help.printful.com/hc/en-us/articles/50263985175953-How-should-I-prepare-my-design-for-embroidery
export const guides: Record<
  string,
  {
    uses: string[];
    art: string;
    advice: string;
    question: string;
    answer: string;
  }
> = {
  tarjetas: {
    uses: [
      'Presentación profesional',
      'Datos de contacto',
      'Eventos y networking',
    ],
    art: 'Prepara el diseño a 9 × 5 cm, con cada cara en una página separada. Si el fondo llega al borde, consulta el sangrado requerido.',
    advice:
      'Prioriza nombre, actividad y contacto. Comprueba la legibilidad y el QR al tamaño final.',
    question: '¿Qué acabado elijo?',
    answer:
      'El mate reduce reflejos. El brillante resalta el color. Si deseas UV selectivo, identifica claramente las zonas que lo llevarán.',
  },
  'volantes-a5': {
    uses: ['Promociones', 'Menús', 'Anuncios de eventos'],
    art: 'Organiza el arte en formato A5, con una página por cara y sangrado según indicación de producción.',
    advice:
      'Usa un titular claro, una imagen relevante y una acción concreta. Reserva el reverso para información adicional.',
    question: '¿Puedo aprovechar ambas caras?',
    answer:
      'Sí. Puedes distribuir la información entre frente y reverso y entregar cada cara por separado.',
  },
  'volantes-a6': {
    uses: ['Invitaciones', 'Cupones', 'Promociones de bolsillo'],
    art: 'Prepara cada cara en formato A6 y consulta el sangrado si el diseño llega al borde.',
    advice:
      'Por su tamaño conviene reducir el texto y probar cualquier código QR impreso al tamaño final.',
    question: '¿Qué información conviene incluir?',
    answer:
      'Una oferta o mensaje principal, una acción clara y los datos necesarios para responder.',
  },
  lonas: {
    uses: ['Anuncios de eventos', 'Señalización', 'Promoción de negocios'],
    art: 'Indica ancho y alto finales, orientación y si necesitas ojales o instalación. Consulta las zonas necesarias para el acabado.',
    advice:
      'Usa titulares grandes y alto contraste para que el mensaje se entienda desde la distancia prevista.',
    question: '¿Cómo elijo entre mate y brillante?',
    answer:
      'El mate ayuda a reducir reflejos y el brillante aporta intensidad visual.',
  },
  vinil: {
    uses: [
      'Vitrinas',
      'Identificación de espacios',
      'Gráficas para superficies lisas',
    ],
    art: 'Mide cada superficie, indica si es vidrio u otro material y confirma el sentido de lectura y el acabado.',
    advice:
      'Revisa divisiones, manijas y obstáculos antes de ubicar texto o imágenes importantes.',
    question: '¿Cómo preparo un diseño para vidrio?',
    answer:
      'Indica desde qué lado se instalará y leerá, y señala las áreas que deseas transparentes.',
  },
  'roll-up': {
    uses: ['Ferias', 'Recepciones', 'Presentaciones comerciales'],
    art: 'Prepara el diseño para 80 × 200 cm y confirma la plantilla de la base y las áreas visibles antes de exportar.',
    advice:
      'Ubica la marca arriba y conserva el mensaje principal a una altura cómoda de lectura.',
    question: '¿Qué información debe destacar?',
    answer:
      'La marca, un mensaje breve y una forma clara de contacto. Evita concentrar información junto a la base.',
  },
  camisetas: {
    uses: ['Uniformes', 'Eventos', 'Regalos personalizados'],
    art: 'Envía el diseño con fondo transparente cuando deba verse la tela. Indica talla, color y ubicación del estampado.',
    advice:
      'Revisa el contraste con la prenda y consulta la reproducción de transparencias y detalles finos.',
    question: '¿El fondo blanco se imprimirá?',
    answer:
      'Si está incluido en el archivo puede formar parte del diseño. Usa transparencia cuando quieras dejar visible la tela.',
  },
  'gorras-malla': {
    uses: ['Identificación de equipo', 'Eventos', 'Promocionales'],
    art: 'Indica el color del frente y entrega el logo o diseño, junto con su tamaño y ubicación deseados.',
    advice:
      'Adapta la composición al panel frontal y evita detalles pequeños que puedan perderse en la curvatura.',
    question: '¿Cómo elijo la técnica?',
    answer:
      'Consulta la compatibilidad del frente y el resultado buscado entre sublimación y DTF antes de preparar el archivo final.',
  },
  'gorras-gabardina': {
    uses: ['Uniformes', 'Eventos', 'Regalos corporativos'],
    art: 'Envía el logotipo y señala su tamaño y ubicación. Para bordado, usa formas sencillas y texto claro.',
    advice:
      'Los detalles muy finos pueden perder definición en hilo. Consulta una adaptación del diseño antes de producir.',
    question: '¿Bordado o DTF?',
    answer:
      'El bordado aporta textura. Consulta DTF para un diseño con muchos colores o degradados.',
  },
  jarros: {
    uses: ['Regalos', 'Recuerdos de eventos', 'Identidad de marca'],
    art: 'Solicita la plantilla correspondiente al jarro e indica qué debe verse a cada lado del asa.',
    advice:
      'Revisa la orientación de nombres y fotografías y evita situar elementos importantes sin verificar su posición.',
    question: '¿Puedo colocar fotos y nombres?',
    answer:
      'Sí. Envía las fotos con buena calidad y revisa la ortografía y la distribución en la plantilla.',
  },
  'banner-x': {
    uses: ['Promociones', 'Ferias', 'Puntos de atención'],
    art: 'Prepara el arte para 60 × 160 cm y confirma con producción la ubicación de las sujeciones.',
    advice:
      'Deja despejadas las zonas de sujeción y usa texto legible desde la distancia prevista.',
    question: '¿Dónde coloco el mensaje principal?',
    answer:
      'En la parte superior o central, evitando las esquinas destinadas a sujetar la gráfica.',
  },
  dipticos: {
    uses: [
      'Presentación de servicios',
      'Programas de eventos',
      'Información institucional',
    ],
    art: 'Confirma el tamaño abierto y cerrado, el sentido del pliegue y la distribución de las cuatro caras.',
    advice:
      'Haz una maqueta doblada para comprobar el orden de lectura antes de exportar.',
    question: '¿Cómo organizo la información?',
    answer:
      'Reserva la portada para el mensaje principal, el interior para los detalles y la contraportada para el contacto.',
  },
  tripticos: {
    uses: [
      'Catálogos breves',
      'Guías informativas',
      'Presentación de servicios',
    ],
    art: 'Confirma la medida abierta, el tipo de pliegue y la plantilla de los seis paneles antes de distribuir el contenido.',
    advice:
      'Imprime y dobla una maqueta para revisar el orden y evitar texto sobre los pliegues.',
    question: '¿Todos los paneles se leen en orden?',
    answer:
      'Depende del pliegue. Una maqueta permite comprobar portada, interior y contraportada antes de producir.',
  },
  pines: {
    uses: ['Identificación', 'Recuerdos de eventos', 'Promocionales'],
    art: 'Consulta la plantilla y el área visible del modelo elegido. Centra el motivo principal y considera el borde.',
    advice:
      'Prefiere una imagen sencilla y texto breve que se lea en un formato pequeño.',
    question: '¿Puedo usar una fotografía?',
    answer:
      'Sí, siempre que tenga calidad suficiente y el sujeto siga siendo reconocible al tamaño final.',
  },
  tomatodos: {
    uses: ['Regalos personalizados', 'Eventos', 'Identificación de equipo'],
    art: 'Confirma el modelo, la zona de personalización y la plantilla. Indica la posición deseada del diseño.',
    advice:
      'Adapta el arte a la curvatura y comprueba la orientación antes de producir.',
    question: '¿El diseño puede rodear todo el tomatodo?',
    answer:
      'Depende del modelo y la técnica. Confirma el área disponible antes de preparar una composición envolvente.',
  },
  polos: {
    uses: ['Uniformes', 'Eventos', 'Presentación de equipos'],
    art: 'Indica talla, color y ubicación del diseño. Envía el logo en buena calidad y consulta el área personalizable.',
    advice:
      'Considera el cuello, la botonera y las costuras al decidir la posición y el tamaño del logo.',
    question: '¿Puedo personalizar el pecho?',
    answer:
      'Consulta la ubicación y técnica disponibles para la prenda elegida y revisa la legibilidad del logo al tamaño final.',
  },
};
