import { useMemo, useState } from 'react';
import { ArrowUpRight, Lightbulb, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { normalize, type Good, type Product } from './domain';
import './templates.css';

const inspiration = [
  {
    title: 'Kit de bienvenida',
    text: 'Combina una prenda, una ficha de bienvenida y un recuerdo de marca.',
    slugs: ['camisetas', 'tarjetas', 'jarros'],
  },
  {
    title: 'Exhibición para una feria',
    text: 'Organiza el mensaje de lejos, el material de mano y un detalle para el visitante.',
    slugs: ['roll-up', 'volantes-a5', 'pines'],
  },
  {
    title: 'Lanzamiento de temporada',
    text: 'Coordina la gráfica de la fachada, la comunicación de bolsillo y la decoración de la vitrina.',
    slugs: ['lonas', 'volantes-a6', 'vinil'],
  },
  {
    title: 'Identidad de equipo',
    text: 'Alinea los colores de uniformes, gorras y materiales de identificación.',
    slugs: ['polos', 'gorras-malla', 'tarjetas'],
  },
];

const concepts = [
  [
    'Imprenta',
    'Menú plegable',
    'Ordena categorías y precios, dejando espacio para actualizaciones.',
    'dipticos',
  ],
  [
    'Imprenta',
    'Tarjeta de fidelidad',
    'Reserva casillas para sellos y explica las condiciones de la promoción.',
    'tarjetas',
  ],
  [
    'Imprenta',
    'Tarjeta de agradecimiento',
    'Incluye un mensaje corto y un medio de contacto.',
    'tarjetas',
  ],
  [
    'Imprenta',
    'Invitación de ceremonia',
    'Confirma fecha, lugar, hora y mecanismo de confirmación.',
    'volantes-a6',
  ],
  [
    'Imprenta',
    'Cuponera promocional',
    'Define vigencia, beneficio y condiciones de cada cupón.',
    'volantes-a6',
  ],
  [
    'Imprenta',
    'Programa de evento',
    'Organiza horarios y puntos de atención en orden de recorrido.',
    'dipticos',
  ],
  [
    'Imprenta',
    'Mapa de servicios',
    'Agrupa zonas y utiliza una leyenda fácil de entender.',
    'tripticos',
  ],
  [
    'Imprenta',
    'Folleto turístico',
    'Incluye rutas, referencias de orientación y contactos vigentes.',
    'tripticos',
  ],
  [
    'Imprenta',
    'Ficha técnica de producto',
    'Prioriza características verificadas y datos de contacto comercial.',
    'volantes-a5',
  ],
  [
    'Imprenta',
    'Recetario de marca',
    'Distingue ingredientes, cantidades y pasos de cada preparación.',
    'volantes-a5',
  ],
  [
    'Imprenta',
    'Guía de cuidados',
    'Ordena las instrucciones por uso, limpieza y almacenamiento.',
    'volantes-a6',
  ],
  [
    'Imprenta',
    'Portafolio breve',
    'Combina fotografías, proyectos seleccionados y datos de contacto.',
    'tripticos',
  ],
  [
    'Gran formato',
    'Cartel de fachada',
    'Mide la zona visible, verifica el montaje y simplifica el texto.',
    'lonas',
  ],
  [
    'Gran formato',
    'Vitrina de temporada',
    'Mide cada cristal y conserva visibilidad en zonas necesarias.',
    'vinil',
  ],
  [
    'Gran formato',
    'Señal de horarios',
    'Verifica los horarios y sitúa el texto a una altura cómoda.',
    'vinil',
  ],
  [
    'Gran formato',
    'Mural de identidad',
    'Define la superficie, uniones y elementos fijos de la pared.',
    'vinil',
  ],
  [
    'Gran formato',
    'Fondo fotográfico',
    'Considera el encuadre de cámara, altura de personas y montaje.',
    'lonas',
  ],
  [
    'Gran formato',
    'Señal de ingreso',
    'Usa una flecha clara y contrasta el texto con el entorno.',
    'lonas',
  ],
  [
    'Gran formato',
    'Directorio de feria',
    'Marca puntos de interés y verifica nombres antes de imprimir.',
    'roll-up',
  ],
  [
    'Gran formato',
    'Exhibidor de recepción',
    'Coloca la marca y el mensaje principal en la parte superior.',
    'roll-up',
  ],
  [
    'Gran formato',
    'Cartel de lanzamiento',
    'Prioriza el nombre, fecha y llamada a la acción.',
    'banner-x',
  ],
  [
    'Gran formato',
    'Cartel de punto de atención',
    'Indica el servicio disponible y cómo iniciar la atención.',
    'banner-x',
  ],
  [
    'Gran formato',
    'Gráfica para escritorio o mostrador',
    'Mide el frente útil y evita zonas de roces frecuentes.',
    'vinil',
  ],
  [
    'Gran formato',
    'Decoración de división de vidrio',
    'Revisa el lado de lectura, transparencia y manijas.',
    'vinil',
  ],
  [
    'Textiles',
    'Camiseta de aniversario',
    'Combina el año con un motivo reconocible y verifica el color de tela.',
    'camisetas',
  ],
  [
    'Textiles',
    'Camiseta para campeonato',
    'Confirma equipos, tallas y posición de las identificaciones.',
    'camisetas',
  ],
  [
    'Textiles',
    'Prenda para voluntariado',
    'Utiliza un identificador legible a distancia y confirma cantidades por talla.',
    'camisetas',
  ],
  [
    'Textiles',
    'Polo para recepción',
    'Ubica el logotipo considerando botonera, bolsillo y costuras.',
    'polos',
  ],
  [
    'Textiles',
    'Uniforme para equipo comercial',
    'Define una paleta compatible con la prenda y legibilidad del logotipo.',
    'polos',
  ],
  [
    'Textiles',
    'Gorra para activación exterior',
    'Adapta el mensaje corto al panel y comprueba el contraste.',
    'gorras-malla',
  ],
  [
    'Textiles',
    'Gorra de equipo institucional',
    'Simplifica los trazos pequeños y consulta la técnica apropiada.',
    'gorras-gabardina',
  ],
  [
    'Textiles',
    'Prenda de campaña solidaria',
    'Usa un motivo principal y verifica autorización de marcas participantes.',
    'camisetas',
  ],
  [
    'Souvenirs',
    'Jarro con retrato',
    'Selecciona la foto original y decide su orientación respecto del asa.',
    'jarros',
  ],
  [
    'Souvenirs',
    'Jarro de graduación',
    'Comprueba nombres, fecha y orden de los elementos.',
    'jarros',
  ],
  [
    'Souvenirs',
    'Jarro con patrón gráfico',
    'Ensaya continuidad del patrón y zonas cercanas al asa.',
    'jarros',
  ],
  [
    'Souvenirs',
    'Jarro de reconocimiento',
    'Verifica el nombre de la persona y deja espacio para el mensaje.',
    'jarros',
  ],
  [
    'Souvenirs',
    'Insignia para participantes',
    'Mantén el símbolo centrado y legible a diámetro reducido.',
    'pines',
  ],
  [
    'Souvenirs',
    'Pin conmemorativo',
    'Reduce los textos finos y revisa el borde circular.',
    'pines',
  ],
  [
    'Souvenirs',
    'Colección de pines ilustrados',
    'Establece una paleta común y verifica cada pieza al tamaño final.',
    'pines',
  ],
  [
    'Souvenirs',
    'Botella de identificación',
    'Decide orientación del nombre y conserva contraste sobre el cuerpo.',
    'tomatodos',
  ],
  [
    'Souvenirs',
    'Botella de reto deportivo',
    'Usa un motivo reconocible y evita texto largo en la curvatura.',
    'tomatodos',
  ],
  [
    'Souvenirs',
    'Botella de encuentro corporativo',
    'Coordina el logo con el tema del evento y comprueba su área útil.',
    'tomatodos',
  ],
  [
    'Souvenirs',
    'Recuerdo de feria con nombre',
    'Comprueba la lista de nombres y solicita una prueba de posicionamiento.',
    'jarros',
  ],
  [
    'Souvenirs',
    'Detalle para cumpleaños',
    'Confirma ortografía, edad y temática antes de componer el diseño.',
    'jarros',
  ],
] as const;
export function Ideas({
  catalog,
  items,
}: {
  catalog: ReadonlyMap<string, Product>;
  items: Good[];
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const [conceptQuery, setConceptQuery] = useState('');
  const [conceptCategory, setConceptCategory] = useState('');
  const visibleConcepts = concepts.filter(
    ([category, title, guide]) =>
      (!conceptCategory || category === conceptCategory) &&
      normalize(category + ' ' + title + ' ' + guide).includes(
        normalize(conceptQuery),
      ),
  );
  const references = useMemo(() => {
    const index = new Map<string, Good>();
    for (const good of items) for (const sku of good.skus) index.set(sku, good);
    return [...catalog.values()]
      .filter((product) => product.published && index.has(product.sku))
      .map((product) => ({ product, good: index.get(product.sku)! }));
  }, [catalog, items]);
  const filtered = references.filter(({ product, good }) =>
    normalize(
      `${product.name} ${product.sku} ${good.category} ${product.description}`,
    ).includes(normalize(query)),
  );
  return (
    <section className="pc-reference-library" id="referencias">
      <div className="pc-template-heading">
        <div>
          <span className="pc-tag">Catálogo comercial</span>
          <h2>{references.length} referencias para explorar</h2>
          <p>
            Consulta los formatos disponibles y abre la ficha de cada
            referencia.
          </p>
        </div>
        <label className="pc-template-filter">
          <Search size={17} />
          <input
            type="search"
            placeholder="Buscar SKU o producto"
            aria-label="Buscar referencias del catálogo"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(12);
            }}
          />
        </label>
      </div>
      <div className="pc-reference-list">
        {filtered.slice(0, limit).map(({ product, good }) => (
          <Link
            to={`/productos/${good.slug}?sku=${encodeURIComponent(product.sku)}`}
            key={product.sku}
          >
            <span>
              <small>
                {product.sku} · {good.category}
              </small>
              <strong>{product.name}</strong>
            </span>
            <ArrowUpRight size={17} />
          </Link>
        ))}
      </div>
      {!filtered.length && (
        <p>No hay referencias que coincidan con la búsqueda.</p>
      )}
      {filtered.length > 12 && (
        <div className="pc-pages">
          <span role="status">
            {Math.min(limit, filtered.length)} de {filtered.length} referencias
          </span>
          {limit < filtered.length && (
            <button onClick={() => setLimit(limit + 12)}>Mostrar más</button>
          )}
          {limit > 12 && (
            <button
              onClick={() => {
                setLimit(12);
                document.getElementById('referencias')?.scrollIntoView();
              }}
            >
              Mostrar menos
            </button>
          )}
        </div>
      )}
      <div className="pc-template-heading pc-concept-header">
        <div>
          <span className="pc-tag">Ideas de diseño · Sin cotización</span>
          <h2>Explora {concepts.length} conceptos de proyecto</h2>
          <p>
            Propuestas de aplicación e inspiración. Cada alternativa comercial
            vinculada debe verificarse según el proyecto.
          </p>
        </div>
        <label className="pc-template-filter">
          <Search size={17} />
          <input
            type="search"
            value={conceptQuery}
            aria-label="Buscar conceptos"
            placeholder="Buscar ideas o aplicaciones"
            onChange={(event) => setConceptQuery(event.target.value)}
          />
        </label>
      </div>
      <div className="pc-options" aria-label="Categorías de inspiración">
        {['', ...new Set(concepts.map(([category]) => category))].map(
          (category) => (
            <button
              key={category}
              type="button"
              aria-pressed={conceptCategory === category}
              onClick={() => setConceptCategory(category)}
            >
              {category || 'Todas'}
            </button>
          ),
        )}
      </div>
      <div className="pc-concept-grid">
        {visibleConcepts.map(([category, title, guide, slug]) => {
          const related = items.find(
            (item) =>
              item.slug === slug && item.skus.some((sku) => catalog.has(sku)),
          );
          return (
            <details key={title}>
              <summary>
                <span>
                  <small>{category} · Concepto</small>
                  <strong>{title}</strong>
                </span>
                <ArrowUpRight size={16} />
              </summary>
              <p>{guide}</p>
              {related && (
                <Link to={`/productos/${related.slug}`}>
                  Alternativa del catálogo · {related.name}
                </Link>
              )}
            </details>
          );
        })}
      </div>
      {!visibleConcepts.length && (
        <p>No encontramos conceptos para esa búsqueda.</p>
      )}
      <h2 className="pc-inspiration-title">
        <Lightbulb size={20} /> Inspiración de proyectos
      </h2>
      <p>
        Ideas de composición. La disponibilidad, las combinaciones y el precio
        de cada proyecto requieren confirmación.
      </p>
      <div className="pc-inspiration-grid">
        {inspiration.map((idea) => (
          <article key={idea.title}>
            <h3>{idea.title}</h3>
            <p>{idea.text}</p>
            <div className="pc-template-links">
              {idea.slugs.map((slug) => {
                const good = items.find(
                  (item) =>
                    item.slug === slug &&
                    item.skus.some((sku) => catalog.has(sku)),
                );
                return good ? (
                  <Link key={slug} to={`/productos/${good.slug}`}>
                    {good.name}
                  </Link>
                ) : null;
              })}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
