import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import {
  Box,
  Camera,
  FileCheck2,
  ImagePlus,
  Palette,
  PersonStanding,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PRODUCT_BASES } from '../../public-site/tools/product-design/products';
import type { ProductBase } from '../../public-site/tools/product-design/types';
import type { Good, Product } from './domain';
import { features } from './ProductGuide';
import {
  PhotoSimulation,
  MaterialSamples,
  SizeComparison,
} from './StudioScenes';
import './studio.css';

const DesignEditor = lazy(() =>
  import('../../public-site/tools/ProductDesignStudio').then((m) => ({
    default: m.ProductDesignStudio,
  })),
);
const Preflight = lazy(() =>
  import('../../public-site/quote/ArtworkPreflightDropzone').then((m) => ({
    default: m.ArtworkPreflightDropzone,
  })),
);

export type LocalImage = {
  src: string;
  name: string;
  width: number;
  height: number;
};
export type Placement = {
  x: number;
  y: number;
  size: number;
  rotation: number;
};
const defaultPlacement = { x: 0, y: 0, size: 100, rotation: 0 };

export const baseByGood: Record<string, string> = {
  camisetas: 'camiseta',
  polos: 'polo',
  jarros: 'taza',
  tomatodos: 'tomatodo',
  'gorras-malla': 'gorra',
  'roll-up': 'rollup',
  'banner-x': 'banner-arana',
};

export async function readLocalImage(file: File): Promise<LocalImage> {
  if (!/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type))
    throw new Error('Elige una imagen PNG, JPG, WebP, GIF o AVIF.');
  if (file.size > 12 * 1024 * 1024)
    throw new Error('La imagen supera el límite de 12 MB.');
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
  const img = new Image();
  img.src = src;
  await img.decode();
  if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 24_000_000) {
    throw new Error('La imagen supera 24 megapíxeles.');
  }
  return {
    src,
    name: file.name,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

type Session = {
  logo: LocalImage | null;
  setLogo: (logo: LocalImage | null) => void;
  placement: Placement;
  setPlacement: (p: Placement) => void;
};
const StudioContext = createContext<Session | null>(null);
export function StudioProvider({ children }: { children: ReactNode }) {
  const [logo, setLogo] = useState<LocalImage | null>(null);
  const [placement, setPlacement] = useState<Placement>(defaultPlacement);
  return (
    <StudioContext.Provider value={{ logo, setLogo, placement, setPlacement }}>
      {children}
    </StudioContext.Provider>
  );
}
function useStudio() {
  const value = useContext(StudioContext);
  if (!value) throw new Error('StudioProvider debe envolver el catálogo.');
  return value;
}

export function ImagePicker({
  label,
  onImage,
}: {
  label: string;
  onImage: (v: LocalImage) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const [message, setMessage] = useState('');
  useEffect(
    () => () => {
      sequence.current += 1;
    },
    [],
  );
  return (
    <div className="pcs-picker">
      <button type="button" onClick={() => ref.current?.click()}>
        <ImagePlus size={18} /> {label}
      </button>
      <input
        ref={ref}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const current = ++sequence.current;
          setMessage('Leyendo imagen…');
          try {
            const image = await readLocalImage(file);
            if (current === sequence.current) {
              onImage(image);
              setMessage('');
            }
          } catch (error) {
            if (current === sequence.current)
              setMessage(
                error instanceof Error
                  ? error.message
                  : 'No se pudo leer la imagen.',
              );
          }
        }}
      />
      {message && <small role="status">{message}</small>}
    </div>
  );
}

function BrandInput() {
  const { logo, setLogo } = useStudio();
  return (
    <div className="pcs-brand">
      {logo && (
        <span className="pcs-logo-chip">
          <img alt="Logo cargado" src={logo.src} />
          <span>{logo.name}</span>
          <button
            type="button"
            aria-label="Quitar logo"
            onClick={() => setLogo(null)}
          >
            <X size={16} />
          </button>
        </span>
      )}
      <ImagePicker
        label={logo ? 'Cambiar logo' : 'Cargar logo'}
        onImage={setLogo}
      />
      <small>
        <ShieldCheck size={15} /> Tu archivo permanece en la sesión del
        navegador.
      </small>
    </div>
  );
}

export function Range({
  label,
  value,
  min,
  max,
  onChange,
  unit = '%',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  unit?: string;
}) {
  return (
    <label className="pcs-range">
      <span>
        {label}{' '}
        <b>
          {value.toLocaleString('es')}
          {unit}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Adjustments() {
  const { logo, placement, setPlacement } = useStudio();
  if (!logo) return null;
  return (
    <div className="pcs-controls">
      <Range
        label="Horizontal"
        value={placement.x}
        min={-35}
        max={35}
        onChange={(x) => setPlacement({ ...placement, x })}
      />
      <Range
        label="Vertical"
        value={placement.y}
        min={-35}
        max={35}
        onChange={(y) => setPlacement({ ...placement, y })}
      />
      <Range
        label="Tamaño"
        value={placement.size}
        min={25}
        max={160}
        onChange={(size) => setPlacement({ ...placement, size })}
      />
      <Range
        label="Rotación"
        value={placement.rotation}
        min={-180}
        max={180}
        unit="°"
        onChange={(rotation) => setPlacement({ ...placement, rotation })}
      />
      <button type="button" onClick={() => setPlacement(defaultPlacement)}>
        <RotateCcw size={16} /> Restablecer
      </button>
    </div>
  );
}

export function placedLayer(base: ProductBase, position: Placement) {
  const { printArea } = base;
  return {
    x: base.defaultX + (position.x / 100) * printArea.width,
    y: base.defaultY + (position.y / 100) * printArea.height,
    size: (base.defaultSize * position.size) / 100,
    rotation: position.rotation,
  };
}

function Mockup({
  base,
  compare = 100,
}: {
  base: ProductBase;
  compare?: number;
}) {
  const { logo, placement } = useStudio();
  const layer = placedLayer(base, placement);
  const area = base.printArea;
  return (
    <div className="pcs-mockup" style={{ aspectRatio: base.ratio }}>
      <img
        className="pcs-base"
        src={base.image}
        loading="lazy"
        alt={base.name + ' sin personalizar'}
      />
      {logo && (
        <div
          className="pcs-artwork"
          style={{ clipPath: 'inset(0 ' + (100 - compare) + '% 0 0)' }}
        >
          <div
            className="pcs-placement"
            style={{
              clipPath:
                'inset(' +
                area.y +
                '% ' +
                (100 - area.x - area.width) +
                '% ' +
                (100 - area.y - area.height) +
                '% ' +
                area.x +
                '%)',
            }}
          >
            <img
              src={logo.src}
              alt="Vista previa de tu marca"
              style={{
                left: layer.x + '%',
                top: layer.y + '%',
                width: layer.size + '%',
                transform:
                  'translate(-50%, -50%) rotate(' + layer.rotation + 'deg)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
function Comparison({ base }: { base: ProductBase }) {
  const [compare, setCompare] = useState(100);
  const { logo } = useStudio();
  return (
    <div>
      <Mockup base={base} compare={compare} />
      {logo && (
        <Range
          label="Antes / después"
          value={compare}
          min={0}
          max={100}
          onChange={setCompare}
        />
      )}
      <small>
        Visualización frontal referencial. El estudio 3D adapta el arte a la
        superficie.
      </small>
    </div>
  );
}
const homeBases = PRODUCT_BASES.filter((b) =>
  Object.values(baseByGood).includes(b.id),
);

export function StudioHome() {
  const { logo } = useStudio();
  return (
    <section className="pcs pcs-home" aria-label="Tu marca en todo">
      <div className="pcs-heading">
        <div>
          <h2>Tu marca en todo</h2>
          <p>
            Carga tu logo una vez y explora cómo se ve en distintos productos.
          </p>
        </div>
        <BrandInput />
      </div>
      <div className="pcs-mockup-grid">
        {homeBases.map((base) => (
          <div key={base.id}>
            <Mockup base={base} />
            <strong>{base.name}</strong>
          </div>
        ))}
      </div>
      {logo && <Adjustments />}
      <small>
        Colocación referencial · La misma marca viaja contigo por el catálogo.
      </small>
    </section>
  );
}

const dimensionsFromSpec = (good: Good, product?: Product) => {
  const value = features(good, product?.sku)[0].match(
    /([\d,.]+)\s*×\s*([\d,.]+)\s*cm/,
  );
  return value
    ? [Number(value[1].replace(',', '.')), Number(value[2].replace(',', '.'))]
    : [0, 0];
};

type Tab = 'mockup' | 'editor' | 'photo' | 'materials' | 'scale' | 'preflight';
export function StudioDetail({
  good,
  product,
  presenting,
}: {
  good: Good;
  product: Product | undefined;
  presenting: boolean;
}) {
  const { logo, placement } = useStudio();
  const base = PRODUCT_BASES.find((b) => b.id === baseByGood[good.slug]);
  const [tab, setTab] = useState<Tab>(base ? 'mockup' : 'materials');
  const [width, height] = dimensionsFromSpec(good, product);
  const tabs: { id: Tab; label: string; icon: typeof Box }[] = [
    ...(base
      ? [
          { id: 'mockup' as const, label: 'Mi marca', icon: ImagePlus },
          { id: 'editor' as const, label: 'Estudio 3D', icon: Box },
        ]
      : []),
    { id: 'photo', label: 'Sobre una foto', icon: Camera },
    ...(good.photos.length
      ? [{ id: 'materials' as const, label: 'Materiales', icon: Palette }]
      : []),
    { id: 'scale', label: 'Escala', icon: PersonStanding },
    { id: 'preflight', label: 'Verificar archivo', icon: FileCheck2 },
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;
  return (
    <section
      className={'pcs pcs-detail' + (presenting ? ' pcs-presenting' : '')}
      aria-label="Estudio de personalización"
    >
      <div className="pcs-heading">
        <div>
          <h2>Tu marca en {good.name.toLocaleLowerCase('es')}</h2>
          <p>Explora acabados, proporciones y propuestas visuales.</p>
        </div>
        <BrandInput />
      </div>
      <div
        className="pcs-tabs"
        role="group"
        aria-label="Herramientas de visualización"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-pressed={activeTab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>
      <div className="pcs-panel">
        {activeTab === 'mockup' && base && (
          <div className="pcs-split">
            <Comparison base={base} />
            <div>
              <h3>Personaliza el frente</h3>
              <p>
                {logo
                  ? 'Ajusta posición, tamaño y giro. Abre el estudio 3D para trabajar la superficie.'
                  : 'Carga el logotipo para probarlo en esta base.'}
              </p>
              <Adjustments />
            </div>
          </div>
        )}
        {activeTab === 'editor' && base && (
          <Suspense fallback={<p role="status">Cargando estudio 3D…</p>}>
            <div className="pcs-editor">
              <DesignEditor
                key={base.id + (logo?.src || '')}
                initialBaseId={base.id}
                quotePath="/cotizador"
                focusedEntry
                sessionOnly
                initialBrand={
                  logo
                    ? {
                        src: logo.src,
                        imageAspect: logo.width / logo.height,
                        ...placedLayer(base, placement),
                      }
                    : undefined
                }
              />
            </div>
          </Suspense>
        )}
        {activeTab === 'photo' && (
          <PhotoSimulation key={good.slug} logo={logo} widthCm={width} />
        )}
        {activeTab === 'materials' && (
          <MaterialSamples key={good.slug} good={good} sku={product?.sku} />
        )}
        {activeTab === 'scale' && (
          <SizeComparison
            key={good.slug + product?.sku}
            widthCm={width}
            heightCm={height}
          />
        )}
        {activeTab === 'preflight' && (
          <Suspense fallback={<p role="status">Cargando verificador…</p>}>
            <Preflight
              key={good.slug + product?.sku}
              initialWidthCm={width || undefined}
              initialHeightCm={height || undefined}
              compact
            />
          </Suspense>
        )}
      </div>
    </section>
  );
}
