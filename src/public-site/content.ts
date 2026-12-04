export type PublicServiceId = 'impresion' | 'gran-formato' | 'rotulos' | 'textil' | 'corte' | 'eventos';

export type PublicServiceFamily = {
  id: PublicServiceId;
  name: string;
  description: string;
  mark: string;
};

export const publicServiceFamilies: PublicServiceFamily[] = [
  { id: 'impresion', name: 'Impresión y papelería', description: 'Piezas gráficas para comunicar tu marca.', mark: '01' },
  { id: 'gran-formato', name: 'Publicidad de gran formato', description: 'Piezas visuales para comunicar en distintos espacios.', mark: '02' },
  { id: 'rotulos', name: 'Rótulos y fachadas', description: 'Identidad visible para espacios y negocios.', mark: '03' },
  { id: 'textil', name: 'Textil y promocionales', description: 'Piezas personalizadas para marcas y equipos.', mark: '04' },
  { id: 'corte', name: 'Piezas y señalética personalizada', description: 'Referencias para piezas y señalización a medida.', mark: '05' },
  { id: 'eventos', name: 'Exhibición y eventos', description: 'Material visual para presentar ideas y proyectos.', mark: '06' },
];

export type ServiceShowcase = {
  badge: string;
  title: string;
  summary: string;
  capabilities: [string, string, string];
  imageAlt: string;
  conceptBrand: string;
};

export const serviceShowcaseContent: Record<PublicServiceId, ServiceShowcase> = {
  impresion: {
    badge: 'IMPRESIÓN · PAPELERÍA · PIEZAS GRÁFICAS',
    title: 'Ideas que toman forma en papel.',
    summary: 'Piezas impresas para presentar tu marca, comunicar una campaña o acompañar la experiencia en tu punto de atención.',
    capabilities: [
      'Papelería comercial, tarjetas, carpetas y material informativo.',
      'Stickers, etiquetas, folletos y catálogos según la necesidad.',
      'Revisamos formato, cantidades, acabados y arte antes de cotizar.',
    ],
    imageAlt: 'Maqueta conceptual de papelería impresa con identidad visual de Apple; ejemplo no oficial.',
    conceptBrand: 'Apple',
  },
  corte: {
    badge: 'CORTE LÁSER · PIEZAS A MEDIDA',
    title: 'Un diseño que encuentra su forma.',
    summary: 'Partimos de tu dibujo, sus dimensiones y el uso previsto para orientar piezas personalizadas con formas definidas.',
    capabilities: [
      'Piezas con siluetas especiales, identificadores y señalética personalizada.',
      'Placas y elementos visuales pensados para integrarse a un espacio.',
      'Material, espesor, acabado y factibilidad se revisan para cada proyecto.',
    ],
    imageAlt: 'Maqueta conceptual de rótulo en acrílico cortado y ensamblado con identidad LEGO; ejemplo no oficial.',
    conceptBrand: 'LEGO',
  },
  rotulos: {
    badge: 'RÓTULOS · FACHADAS · IDENTIDAD ESPACIAL',
    title: 'Tu marca, visible desde el primer vistazo.',
    summary: 'Diseñamos la presencia visual de un local o espacio a partir de su fachada, el punto de vista y la identidad que quieres comunicar.',
    capabilities: [
      'Rótulos, letras con volumen e identificación para espacios comerciales.',
      'Propuestas visuales para fachadas, vitrinas y puntos de atención.',
      'Medidas, materiales, iluminación e instalación se confirman al revisar el lugar.',
    ],
    imageAlt: 'Maqueta conceptual de fachada con rótulo dimensional e identidad Starbucks; ejemplo no oficial.',
    conceptBrand: 'Starbucks',
  },
  'gran-formato': {
    badge: 'GRAN FORMATO · GRÁFICA PARA ESPACIOS',
    title: 'Haz que tu mensaje ocupe su espacio.',
    summary: 'Gráfica de mayor escala para comunicar a distancia o dar continuidad visual a una superficie, vitrina o ambiente.',
    capabilities: [
      'Lonas, banners y piezas gráficas para espacios interiores o exteriores.',
      'Gráfica para vitrinas, superficies y presentaciones visuales.',
      'El lugar, la medida, la distancia de lectura y el uso orientan cada propuesta.',
    ],
    imageAlt: 'Maqueta conceptual de banner impreso de gran formato con identidad Coca-Cola; ejemplo no oficial.',
    conceptBrand: 'Coca-Cola',
  },
  textil: {
    badge: 'TEXTIL · PRENDAS · ARTÍCULOS PROMOCIONALES',
    title: 'Una identidad que acompaña a tu equipo.',
    summary: 'Prendas y artículos personalizados para equipos, actividades, campañas o detalles de marca.',
    capabilities: [
      'Prendas para equipos y piezas textiles con identidad visual.',
      'Artículos promocionales para entregar, presentar o acompañar una actividad.',
      'Definimos contigo pieza, cantidades, tallas, colores y ubicación del diseño.',
    ],
    imageAlt: 'Maqueta conceptual de sudadera y gorra textiles con identidad Nike; ejemplo no oficial.',
    conceptBrand: 'Nike',
  },
  eventos: {
    badge: 'EVENTOS · FERIAS · EXHIBICIÓN',
    title: 'Una experiencia, muchas piezas en sintonía.',
    summary: 'Apoyos visuales para presentar una marca, ordenar un espacio y dar unidad a ferias, lanzamientos o activaciones.',
    capabilities: [
      'Fondos, displays y piezas para exhibición o presentaciones.',
      'Elementos visuales que ayudan a organizar un stand o punto de encuentro.',
      'El tipo de evento, el espacio, las medidas y la fecha definen el alcance.',
    ],
    imageAlt: 'Maqueta conceptual de montaje para evento con identidad Netflix; ejemplo no oficial.',
    conceptBrand: 'Netflix',
  },
};

export const serviceDeliverableTags: Record<PublicServiceId, [string, string, string, string]> = {
  impresion: ['Papelería comercial', 'Tarjetas y carpetas', 'Stickers y etiquetas', 'Folletería y catálogos'],
  'gran-formato': ['Lonas y piezas de gran formato', 'Gráfica para superficies', 'Banners y estructuras visuales', 'Gráfica para vitrinas'],
  rotulos: ['Rótulos para espacios', 'Letras con volumen', 'Identidad para fachadas', 'Piezas con iluminación por consultar'],
  textil: ['Prendas personalizadas', 'Artículos para equipos', 'Gorras y accesorios por consultar', 'Artículos promocionales'],
  corte: ['Piezas con formas especiales', 'Señalética informativa', 'Piezas personalizadas', 'Placas e identificadores'],
  eventos: ['Backings y fondos', 'Stands y exhibición', 'Displays publicitarios', 'Material para activaciones'],
};

export type CreativePillar = {
  id: 'diseno-marca' | 'publicidad-espacios' | 'marketing-activaciones';
  mark: string;
  badge: string;
  title: string;
  summary: string;
  capabilities: [string, string, string];
  recommendedServiceId: PublicServiceId;
  ctaLabel: string;
};

export const creativePillars: CreativePillar[] = [
  {
    id: 'diseno-marca',
    mark: '01',
    badge: 'DISEÑO GRÁFICO & MARCA',
    title: 'Diseño que ordena cómo se ve y se recuerda tu negocio.',
    summary: 'Desde la idea visual y la composición gráfica hasta la preparación técnica del archivo para que tu marca mantenga coherencia en papel, redes o gran formato.',
    capabilities: [
      'Desarrollo y adaptación de artes gráficos para campañas, empaques y puntos de venta',
      'Cuidado de jerarquía visual, color, proporción y lectura a corta o larga distancia',
      'Adaptación de artes según el formato y la técnica que se confirme para el proyecto',
    ],
    recommendedServiceId: 'impresion',
    ctaLabel: 'Cotizar diseño e impresión',
  },
  {
    id: 'publicidad-espacios',
    mark: '02',
    badge: 'PUBLICIDAD EXTERIOR & ESPACIOS',
    title: 'Presencia física para fachadas, vitrinas y puntos de atención.',
    summary: 'Convertimos tu local o superficie comercial en un punto visible y ordenado mediante rótulos, estructuras, impresión de gran formato y señalización.',
    capabilities: [
      'Rótulos, cajas de luz, letras corpóreas e identificación frontal de negocios',
      'Gráfica para superficies, vitrinas o paredes con opciones según cada proyecto',
      'Señalización y piezas visuales para espacios, con materiales y montaje por confirmar',
    ],
    recommendedServiceId: 'rotulos',
    ctaLabel: 'Cotizar rótulos o gran formato',
  },
  {
    id: 'marketing-activaciones',
    mark: '03',
    badge: 'MARKETING PROMOCIONAL & EVENTOS',
    title: 'Piezas personalizadas y exhibición para impulsar tus campañas.',
    summary: 'Acompañamos lanzamientos, ferias, promociones y equipos de trabajo con textil personalizado, artículos promocionales y apoyos visuales para eventos.',
    capabilities: [
      'Camisetas, uniformes y artículos promocionales personalizados para equipos o clientes',
      'Fondos de prensa, displays, portapendones y apoyos visuales para ferias o stands',
      'Conjuntos gráficos coordinados para temporadas comerciales, sorteos y activaciones',
    ],
    recommendedServiceId: 'eventos',
    ctaLabel: 'Cotizar campaña o promocionales',
  },
];

export type ProjectOrientatorGoal = {
  id: string;
  label: string;
  subtitle: string;
  serviceId: PublicServiceId;
  secondaryServiceId: PublicServiceId;
  why: string;
};

export const projectOrientatorGoals: ProjectOrientatorGoal[] = [
  {
    id: 'fachada-local',
    label: 'Identificar o renovar mi local',
    subtitle: 'Rótulos, cajas de luz, letras corpóreas y fachada',
    serviceId: 'rotulos',
    secondaryServiceId: 'gran-formato',
    why: 'Ideal cuando abres un punto de atención o buscas que tu negocio destaque con claridad desde el exterior.',
  },
  {
    id: 'campana-gran-formato',
    label: 'Visibilidad en gran formato',
    subtitle: 'Piezas de gran formato y gráfica para espacios',
    serviceId: 'gran-formato',
    secondaryServiceId: 'impresion',
    why: 'Pensado para comunicar promociones a distancia, vestir paredes o aprovechar vitrinas comerciales.',
  },
  {
    id: 'imagen-impresa',
    label: 'Papelería, stickers e impresos',
    subtitle: 'Tarjetas, catálogos, etiquetas y material comercial',
    serviceId: 'impresion',
    secondaryServiceId: 'corte',
    why: 'Para presentar tu marca en mano del cliente, etiquetar productos o respaldar la atención comercial.',
  },
  {
    id: 'equipo-promocionales',
    label: 'Uniformes y promocionales',
    subtitle: 'Camisetas, gorras, tazas y obsequios corporativos',
    serviceId: 'textil',
    secondaryServiceId: 'eventos',
    why: 'Une la imagen de tu equipo de trabajo o entrega artículos personalizados en campañas y activaciones.',
  },
  {
    id: 'senaletica-corte',
    label: 'Señalética y piezas personalizadas',
    subtitle: 'Placas, formas y elementos para espacios',
    serviceId: 'corte',
    secondaryServiceId: 'rotulos',
    why: 'Cuando quieres consultar por una pieza con forma propia, señalización de recorridos o un detalle para tu espacio.',
  },
  {
    id: 'feria-evento',
    label: 'Feria, stand o activación',
    subtitle: 'Fondos, displays, exhibidores y presentación visual',
    serviceId: 'eventos',
    secondaryServiceId: 'textil',
    why: 'Reúne varias piezas gráficas bajo un mismo concepto para presentar tu marca en un evento o actividad.',
  },
];

// Dirección y canales confirmados por Visual Corp el 8 de octubre de 2026.
export const publicAddress = 'Av. Jaime Roldós y General Andrade, Milagro';
export const multiProductQuoteService = 'Varios productos de la tienda';

export const serviceProjectPrompts: Record<PublicServiceId, string> = {
  impresion: 'Cuéntanos qué pieza impresa necesitas, la cantidad aproximada y si ya tienes un diseño.',
  'gran-formato': 'Comparte dónde se verá la pieza, las medidas aproximadas y el mensaje que quieres comunicar.',
  rotulos: 'Envíanos una foto del espacio, las medidas aproximadas, tu logotipo o texto y la fecha ideal. Revisaremos contigo qué información hace falta para orientar la propuesta.',
  textil: 'Indícanos el tipo de pieza, la cantidad aproximada y si tienes un arte o referencia.',
  corte: 'Descríbenos la pieza, las medidas aproximadas y el material que tienes en mente.',
  eventos: 'Cuéntanos el tipo de evento, el espacio disponible y las piezas visuales que imaginas.',
};

/** Guía pública para orientar el brief de cada familia, sin prometer disponibilidad ni condiciones comerciales. */
export const serviceDetailContent: Record<PublicServiceId, {
  headline: string;
  introduction: string;
  situations: [string, string, string];
  checklist: [string, string, string];
  preparation: string;
  relatedServices: [string, string, string];
}> = {
  impresion: {
    headline: 'Una idea también empieza en papel.',
    introduction: 'Cada pieza impresa tiene un propósito: presentar una marca, compartir un mensaje o acompañar un punto de atención. Cuéntanos qué quieres comunicar y encontraremos contigo el formato adecuado.',
    situations: ['Presentar tu marca con material gráfico', 'Compartir información de una campaña', 'Acompañar un punto de venta o atención'],
    checklist: ['La pieza o el uso que tienes en mente', 'La cantidad aproximada y el tamaño, si ya los conoces', 'El diseño, logotipo o referencia, si los tienes'],
    preparation: 'Si aún no definiste formato, envíanos el objetivo y te ayudamos a organizar los detalles para cotizar.',
    relatedServices: ['gran-formato', 'textil', 'eventos'],
  },
  'gran-formato': {
    headline: 'Haz que tu mensaje se vea en su espacio.',
    introduction: 'Las piezas de gran formato se entienden mejor con el lugar a la vista. La medida, la distancia y si se usarán dentro o fuera ayudan a orientar la propuesta.',
    situations: ['Comunicar una campaña a mayor distancia', 'Dar presencia gráfica a un espacio', 'Acompañar una presentación o actividad'],
    checklist: ['Dónde se colocará la pieza y si será interior o exterior', 'Las medidas aproximadas y cuántas piezas necesitas', 'Una foto del espacio y tu arte o referencia, si los tienes'],
    preparation: 'Una fotografía y medidas aproximadas ayudan a comprender el contexto. La solución y sus condiciones se confirman al revisar el proyecto.',
    relatedServices: ['rotulos', 'impresion', 'eventos'],
  },
  rotulos: {
    headline: 'Rótulos luminosos y letras corpóreas en Milagro.',
    introduction: 'Diseñamos rótulos para que la identidad de tu negocio se lea en el espacio donde atiendes. Una foto, medidas aproximadas y el mensaje que quieres mostrar ayudan a orientar la conversación.',
    situations: ['Letras corpóreas para dar relieve al nombre de tu negocio', 'Rótulos luminosos para puntos de venta y fachadas', 'Una identidad visual que se reconozca desde distintos ángulos'],
    checklist: ['Una foto frontal y otra desde el ángulo de lectura, si es posible', 'Las medidas aproximadas y el lugar donde irá la pieza', 'Tu logotipo o texto y la fecha ideal para el proyecto'],
    preparation: 'Si aún no has definido el material, cuéntanos dónde irá el rótulo y qué quieres comunicar. El formato, alcance, valores y tiempos se confirman al revisar el proyecto.',
    relatedServices: ['corte', 'gran-formato', 'impresion'],
  },
  textil: {
    headline: 'Una marca que también se lleva puesta.',
    introduction: 'Las prendas y los artículos promocionales permiten llevar una identidad a un equipo, una actividad o un regalo. Las cantidades y las características de la pieza orientan la consulta.',
    situations: ['Identificar un equipo o grupo', 'Llevar una imagen de marca a una actividad', 'Personalizar artículos para entregar o regalar'],
    checklist: ['Qué prenda o artículo tienes en mente', 'Cuántas piezas necesitas y qué tallas o colores consideras', 'El diseño, la ubicación y el tamaño aproximado del estampado'],
    preparation: 'Si aún estás definiendo la pieza, cuéntanos para quién es y cómo se usará. Las opciones se confirman contigo antes de cotizar.',
    relatedServices: ['eventos', 'impresion', 'gran-formato'],
  },
  corte: {
    headline: 'Dale forma a cada detalle.',
    introduction: 'El corte, el grabado y la señalética ayudan a definir formas y comunicar en un espacio. El diseño, las medidas y el uso previsto sirven para orientar cada solicitud.',
    situations: ['Identificar espacios o indicar recorridos', 'Crear una pieza personalizada para un negocio', 'Consultar por una pieza con forma propia'],
    checklist: ['Una imagen, dibujo o archivo de la forma deseada', 'Las dimensiones y la cantidad aproximada', 'El material, si ya lo tienes definido'],
    preparation: 'Si no conoces el material, describe dónde irá y qué resultado esperas. Revisaremos contigo el alcance y las alternativas disponibles.',
    relatedServices: ['rotulos', 'gran-formato', 'impresion'],
  },
  eventos: {
    headline: 'Que tu presentación tenga un hilo visual.',
    introduction: 'Una actividad, feria o presentación puede reunir varias piezas visuales. El tipo de encuentro, el espacio y la información principal ayudan a imaginar una propuesta coherente.',
    situations: ['Presentar una marca en una actividad', 'Organizar la información dentro de un espacio', 'Preparar apoyos visuales para una feria o presentación'],
    checklist: ['El tipo de evento y la fecha prevista', 'Una foto o descripción del espacio y sus medidas', 'Qué quieres comunicar y qué piezas estás imaginando'],
    preparation: 'Si todavía no sabes qué piezas elegir, cuéntanos qué quieres lograr y revisaremos contigo un punto de partida.',
    relatedServices: ['gran-formato', 'textil', 'impresion'],
  },
};

export const publicNavigation = [
  { label: 'Inicio', to: '/' },
  { label: 'Servicios', to: '/servicios', children: publicServiceFamilies.map(({ id, name }) => ({ label: name, to: `/servicios/${id}` })) },
  { label: 'La empresa', to: '/nosotros', children: [
    { label: 'Quiénes somos', to: '/nosotros' },
    { label: 'Cómo trabajamos', to: '/como-trabajamos' },
  ] },
  { label: 'Contacto', to: '/contacto' },
];
