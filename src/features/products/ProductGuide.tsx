import { useState } from 'react';
import {
  Ruler,
  FileCheck2,
  MessageCircleQuestion,
  Lightbulb,
  ChevronDown,
} from 'lucide-react';
import { guides } from './guides';
import type { Good } from './domain';

const specs: Record<string, string[]> = {
  tarjetas: ['9 × 5 cm', 'Couché 350 g', '1 o 2 caras'],
  'volantes-a5': ['14,8 × 21 cm', 'Couché 115 g', '1 o 2 caras'],
  'volantes-a6': ['10,5 × 14,8 cm', 'Couché 115 g', '1 o 2 caras'],
  lonas: ['A medida', '12 o 13 oz', 'Por m²'],
  vinil: ['A medida', 'Adhesivo', 'Por m²'],
  'roll-up': ['80 × 200 cm', 'Lona premium', 'Retráctil'],
  camisetas: ['S a XL', 'Algodón', 'DTF A3'],
  'gorras-malla': ['Frente personalizable', 'Malla', 'DTF o sublimación'],
  'gorras-gabardina': ['Frontal', 'Gabardina', 'Bordado o DTF'],
  jarros: ['11 oz', 'Blanco', 'Sublimación'],
  'banner-x': ['60 × 160 cm', 'Lona premium', 'Soporte en X'],
  dipticos: ['A4 abierto', 'Couché 115 g', '4 paneles'],
  tripticos: ['29 × 21 cm', 'Couché 115 g', '6 paneles'],
  pines: ['Ø 58 mm', 'Circular', 'Pin publicitario'],
  tomatodos: ['500 ml', 'Aluminio', 'Sublimación'],
  polos: ['S a XL', 'Con bolsillo', 'Bordado'],
};
export function features(g: Good, sku?: string) {
  const [size, ...rest] = g.specs?.length
    ? g.specs
    : Object.hasOwn(specs, g.slug)
      ? specs[g.slug]
      : [g.group, g.category, 'Consultar'];
  if (sku === 'SV170') return [size, 'Couché 350 g', 'UV · 1 cara'];
  if (sku === 'PF008' || sku === 'PF004')
    return [
      size,
      'Couché 350 g',
      sku === 'PF008' ? 'Mate · 2 caras' : 'Brillo · 2 caras',
    ];
  if (sku === 'PF011' || sku === 'SV173' || sku === 'SV174' || sku === 'SV171')
    return [
      size,
      rest[0],
      sku === 'PF011' || sku === 'SV173' ? '1 cara' : '2 caras',
    ];

  return [
    sku === 'PI005' ? '120 × 200 cm' : sku === 'PI006' ? '200 × 200 cm' : size,
    ...rest,
  ];
}
export function ProductGuide({ g, sku }: { g: Good; sku?: string }) {
  const data = guides[g.slug];
  if (!data?.uses) return null;

  return (
    <div className="pc-info">
      <span className="pc-tag">Ideas de uso</span>
      <div className="pc-use">
        {data.uses.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
      <details open>
        <summary>
          <FileCheck2 size={20} />
          Antes de imprimir
          <ChevronDown size={18} />
        </summary>
        <p>
          {g.slug === 'roll-up'
            ? data.art.replace('80 × 200 cm', features(g, sku)[0])
            : data.art}
        </p>
      </details>
      <details>
        <summary>
          <MessageCircleQuestion size={20} />
          {data.question}
          <ChevronDown size={18} />
        </summary>
        <p>{data.answer}</p>
      </details>
      <div className="pc-tip">
        <Lightbulb size={20} />
        <p>{data.advice}</p>
      </div>
    </div>
  );
}
const formats = [
  [
    ['Tarjeta', 9, 5],
    ['A6', 10.5, 14.8],
    ['A5', 14.8, 21],
    ['A4', 29.7, 21],
  ],
  [
    ['Banner X', 60, 160],
    ['Roll up', 80, 200],
    ['Roll up', 120, 200],
    ['Roll up', 200, 200],
  ],
] as const;
export function Scale({ slug, sku }: { slug: string; sku?: string }) {
  const large = ['roll-up', 'banner-x'].includes(slug);
  const selected: Record<string, number> = {
    tarjetas: 0,
    'volantes-a6': 1,
    'volantes-a5': 2,
    dipticos: 3,
    'banner-x': 0,
    'roll-up': sku === 'PI006' ? 3 : sku === 'PI005' ? 2 : 1,
  };
  const [index, choose] = useState(selected[slug]);
  if (!Number.isInteger(index)) return null;
  const group = formats[large ? 1 : 0];
  const max = large ? 200 : 29.7;
  const [name, w, h] = group[index];
  return (
    <section className="pc-scale">
      <div className="pc-row">
        <strong>
          <Ruler size={18} /> Compara tamaños
        </strong>
        <small>Proporción relativa</small>
      </div>
      <div className="pc-diagram">
        {group.map(([label, x, y], i) => (
          <button
            key={i}
            aria-pressed={index === i}
            aria-label={label + ' ' + x + ' × ' + y + ' cm'}
            onClick={() => choose(i)}
          >
            <span
              style={{
                width: (x / max) * 100 + '%',
                height: (y / max) * 100 + '%',
              }}
            />
            <b>{label}</b>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <strong>
          {name} · {w.toLocaleString('es')} × {h.toLocaleString('es')} cm
        </strong>
        <small>Solo referencia. La comparación mantiene tu cotización.</small>
      </div>
    </section>
  );
}
