import { useState, type CSSProperties, type PointerEvent } from 'react';
import { Crosshair, PersonStanding, Search, RotateCcw } from 'lucide-react';
import type { Good } from './domain';
import { ImagePicker, Range, type LocalImage } from './Studio';
import first from './photos0.webp';
import second from './photos1.webp';
import third from './photos2.webp';

type Point = { x: number; y: number };

export function PhotoSimulation({
  logo,
  widthCm,
}: {
  logo: LocalImage | null;
  widthCm: number;
}) {
  const [photo, setPhoto] = useState<LocalImage | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [referenceCm, setReferenceCm] = useState('');
  const [artCm, setArtCm] = useState(widthCm ? String(widthCm) : '');
  const [position, setPosition] = useState<Point>({ x: 50, y: 50 });
  const [relativeSize, setRelativeSize] = useState(30);
  const [rotation, setRotation] = useState(0);
  const [compare, setCompare] = useState(100);
  const [calibrating, setCalibrating] = useState(false);
  const [opacity, setOpacity] = useState(86);
  const pixelsBetween =
    photo && points.length === 2
      ? Math.hypot(
          ((points[1].x - points[0].x) * photo.width) / 100,
          ((points[1].y - points[0].y) * photo.height) / 100,
        )
      : 0;
  const referenceValid =
    Number(referenceCm) > 0 && Number.isFinite(Number(referenceCm));
  const calibration =
    pixelsBetween > 0 && referenceValid
      ? pixelsBetween / Number(referenceCm)
      : 0;
  const artWidth =
    photo && calibration && Number(artCm) > 0 && Number.isFinite(Number(artCm))
      ? ((calibration * Number(artCm)) / photo.width) * 100
      : relativeSize;

  function place(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const point = {
      x: Math.min(
        100,
        Math.max(0, ((e.clientX - rect.left) / rect.width) * 100),
      ),
      y: Math.min(
        100,
        Math.max(0, ((e.clientY - rect.top) / rect.height) * 100),
      ),
    };
    if (calibrating) {
      const next = points.length === 1 ? [...points, point] : [point];
      setPoints(next);
      if (next.length === 2) setCalibrating(false);
    } else setPosition(point);
  }
  function resetPhoto(value: LocalImage) {
    setPhoto(value);
    setPoints([]);
    setCalibrating(false);
    setPosition({ x: 50, y: 50 });
    setCompare(100);
  }
  return (
    <>
      <div className="pcs-row">
        <div>
          <h3>Simula la instalación</h3>
          <p>
            Usa una fotografía del espacio y una medida conocida en el mismo
            plano.
          </p>
        </div>
        <ImagePicker
          label={photo ? 'Cambiar foto' : 'Cargar foto del espacio'}
          onImage={resetPhoto}
        />
      </div>
      {!photo && (
        <div className="pcs-empty">
          <Crosshair size={30} />
          <p>La imagen y los ajustes se quedan en este navegador.</p>
        </div>
      )}
      {photo && (
        <div className="pcs-split pcs-photo-split">
          <div>
            <div
              className="pcs-photo-stage"
              role="img"
              aria-label={
                calibrating
                  ? 'Marca una referencia con dos puntos de la foto'
                  : 'Vista previa de instalación'
              }
              onPointerDown={place}
              style={{ aspectRatio: photo.width / photo.height }}
            >
              <img className="pcs-scene" src={photo.src} alt={photo.name} />
              {logo && (
                <div
                  className="pcs-artwork"
                  style={{ clipPath: 'inset(0 ' + (100 - compare) + '% 0 0)' }}
                >
                  <img
                    className="pcs-scene-logo"
                    src={logo.src}
                    alt=""
                    style={{
                      left: position.x + '%',
                      top: position.y + '%',
                      width: Math.min(500, artWidth) + '%',
                      opacity: opacity / 100,
                      transform:
                        'translate(-50%, -50%) rotate(' + rotation + 'deg)',
                    }}
                  />
                </div>
              )}
              {compare < 100 && compare > 0 && (
                <span className="pcs-divider" style={{ left: compare + '%' }} />
              )}
              {points.map((p, i) => (
                <span
                  key={i}
                  className="pcs-point"
                  style={{ left: p.x + '%', top: p.y + '%' }}
                >
                  {i + 1}
                </span>
              ))}
            </div>
            {logo && (
              <Range
                label="Comparación antes / después"
                value={compare}
                min={0}
                max={100}
                onChange={setCompare}
              />
            )}
            <div className="pcs-row">
              <button
                type="button"
                onClick={() => {
                  setPoints([]);
                  setCalibrating(true);
                }}
              >
                <Crosshair size={17} />{' '}
                {calibrating
                  ? 'Seleccionando puntos…'
                  : 'Calibrar con dos puntos'}
              </button>
              {points.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPoints([]);
                    setCalibrating(false);
                  }}
                >
                  <RotateCcw size={15} /> Quitar referencia
                </button>
              )}
            </div>
            <small role="status">
              {calibrating
                ? 'Selecciona el inicio y el final de una distancia conocida en la imagen.'
                : points.length === 2
                  ? 'Referencia seleccionada. Introduce su distancia real.'
                  : 'Toca en la foto para mover el logo.'}
            </small>
          </div>
          <div className="pcs-photo-inputs">
            <label>
              Distancia entre los puntos (cm)
              <input
                type="number"
                min="0.1"
                step="0.1"
                inputMode="decimal"
                value={referenceCm}
                onChange={(e) => setReferenceCm(e.target.value)}
              />
            </label>
            {calibration > 0 && (
              <small>
                Referencia calculada: {calibration.toFixed(2)} px/cm en ese
                plano.
              </small>
            )}
            {logo && (
              <>
                <label>
                  Ancho de aplicación del arte (cm)
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    inputMode="decimal"
                    value={artCm}
                    onChange={(e) => setArtCm(e.target.value)}
                  />
                </label>
                {!(calibration > 0 && Number(artCm) > 0) && (
                  <Range
                    label="Ancho visual"
                    min={5}
                    max={100}
                    value={relativeSize}
                    onChange={setRelativeSize}
                  />
                )}
                <Range
                  label="Horizontal"
                  min={0}
                  max={100}
                  value={Math.round(position.x)}
                  onChange={(x) => setPosition({ ...position, x })}
                />
                <Range
                  label="Vertical"
                  min={0}
                  max={100}
                  value={Math.round(position.y)}
                  onChange={(y) => setPosition({ ...position, y })}
                />
                <Range
                  label="Rotación"
                  min={-180}
                  max={180}
                  value={rotation}
                  unit="°"
                  onChange={setRotation}
                />
                <Range
                  label="Opacidad"
                  min={20}
                  max={100}
                  value={opacity}
                  onChange={setOpacity}
                />
              </>
            )}
            {!logo && (
              <p>Carga tu marca arriba para colocarla sobre la foto.</p>
            )}
            <small>
              La escala es aproximada para superficies situadas en el mismo
              plano de referencia. La perspectiva, curvatura y montaje real
              requieren comprobación.
            </small>
          </div>
        </div>
      )}
    </>
  );
}

function photoStyle(id: number, zoom = 1): CSSProperties {
  const col = id % 4;
  const row = Math.floor((id % 12) / 4);
  // Center the chosen tile at every zoom level without leaking adjacent tiles.
  const x = ((col + 0.5) * 100) / 4;
  const y = ((row + 0.5) * 100) / 3;
  return {
    backgroundImage:
      'url(' + (id < 12 ? first : id < 24 ? second : third) + ')',
    backgroundSize: 400 * zoom + '% ' + 300 * zoom + '%',
    backgroundPosition:
      (x * 4 * zoom - 50) / (4 * zoom - 1) +
      '% ' +
      (y * 3 * zoom - 50) / (3 * zoom - 1) +
      '%',
  };
}
const finishes = [
  { id: 'matte', label: 'Mate', text: 'Luz difusa y contraste suave.' },
  {
    id: 'gloss',
    label: 'Brillante',
    text: 'Reflejo más intenso al mover la luz.',
  },
  {
    id: 'uv',
    label: 'UV selectivo',
    text: 'Brillo localizado en detalles del arte.',
  },
  {
    id: 'metal',
    label: 'Metalizado',
    text: 'Reflejos direccionales sobre la superficie.',
  },
  {
    id: 'diecut',
    label: 'Troquelado',
    text: 'Contorno independiente del fondo.',
  },
  {
    id: 'acrylic',
    label: 'Acrílico',
    text: 'Translucidez y reflejo de borde.',
  },
  {
    id: 'perforated',
    label: 'Microperforado',
    text: 'Trama de perforaciones en la superficie.',
  },
  {
    id: 'holographic',
    label: 'Holográfico',
    text: 'Tonos iridiscentes que cambian con la iluminación.',
  },
  { id: 'embroidery', label: 'Bordado', text: 'Textura de hilos y relieve.' },
  {
    id: 'letters',
    label: 'Letras con luz',
    text: 'Iluminación simulada de letras corpóreas.',
  },
] as const;

function FinishTile({
  finish,
  light,
  night,
  zoom,
  logo,
}: {
  finish: string;
  light: number;
  night: boolean;
  zoom: number;
  logo?: LocalImage | null;
}) {
  return (
    <div
      className="pcs-finish-tile"
      data-finish={finish}
      data-night={night}
      style={{ '--light': light + '%', '--zoom': zoom } as CSSProperties}
    >
      <div className="pcs-finish-object">
        <div className="pcs-finish-mark">
          {logo ? <img src={logo.src} alt="" /> : <span>V</span>}
        </div>
        <div className="pcs-finish-lines" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <span className="pcs-finish-shine" />
      </div>
    </div>
  );
}

export function MaterialSamples({
  good,
  sku,
  logo,
}: {
  good: Good;
  sku?: string;
  logo?: LocalImage | null;
}) {
  const ids = good.photos;
  const initial = sku === 'SV170' ? 'uv' : sku === 'PF004' ? 'gloss' : 'matte';
  const [selected, setSelected] = useState(0);
  const [finish, setFinish] = useState<string>(initial);
  const [zoom, setZoom] = useState(1);
  const [light, setLight] = useState(50);
  const [compare, setCompare] = useState(50);
  const [night, setNight] = useState(false);
  const current = finishes.find((item) => item.id === finish);
  return (
    <>
      <div className="pcs-split">
        <div>
          <div
            className="pcs-finish-comparison"
            role="img"
            aria-label={'Comparación de mate y ' + current?.label}
          >
            <FinishTile
              finish={finish}
              light={light}
              night={night}
              zoom={zoom}
              logo={logo}
            />
            <div
              className="pcs-finish-overlay"
              style={{ clipPath: 'inset(0 ' + (100 - compare) + '% 0 0)' }}
            >
              <FinishTile
                finish="matte"
                light={light}
                night={night}
                zoom={zoom}
                logo={logo}
              />
            </div>
            <div className="pcs-divider" style={{ left: compare + '%' }} />
            <div className="pcs-finish-labels">
              <span>Mate</span>
              <span>{current?.label}</span>
            </div>
          </div>
          <Range
            label="Desliza para comparar acabados"
            value={compare}
            min={0}
            max={100}
            onChange={setCompare}
          />
          <Range
            label="Posición de la luz simulada"
            value={light}
            min={0}
            max={100}
            onChange={setLight}
          />
          <div
            className="pcs-tabs"
            role="group"
            aria-label="Iluminación y lupa"
          >
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-pressed={zoom === 1}
            >
              Vista completa
            </button>
            <button
              type="button"
              onClick={() => setZoom(2)}
              aria-pressed={zoom === 2}
            >
              <Search size={16} /> Lupa 2×
            </button>
            <button
              type="button"
              onClick={() => setZoom(3)}
              aria-pressed={zoom === 3}
            >
              3×
            </button>
            <button
              type="button"
              onClick={() => setNight(!night)}
              aria-pressed={night}
            >
              {night ? 'Noche' : 'Día'}
            </button>
          </div>
        </div>
        <div className="pcs-photo-inputs">
          <h3>Laboratorio visual de materiales</h3>
          <p>{current?.text}</p>
          <div
            className="pcs-tabs"
            role="group"
            aria-label="Acabados ilustrativos"
          >
            {finishes.map((mode) => (
              <button
                type="button"
                key={mode.id}
                aria-pressed={mode.id === finish}
                onClick={() => setFinish(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <small>
            Simulación orientativa de acabados. Confirma la compatibilidad con
            el producto y compara una muestra física.
          </small>
        </div>
      </div>
      {ids.length > 0 && (
        <div className="pcs-sample-gallery">
          <div
            className="pcs-material"
            role="img"
            aria-label={'Imagen ilustrativa de ' + good.name}
            style={photoStyle(ids[selected], zoom)}
          />
          <div>
            <h3>Muestras de {good.name.toLocaleLowerCase('es')}</h3>
            <p>{good.text}</p>
            <div className="pcs-thumbs">
              {ids.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  aria-label={'Muestra visual ' + (i + 1)}
                  aria-pressed={selected === i}
                  onClick={() => setSelected(i)}
                  style={photoStyle(id)}
                />
              ))}
            </div>
            <small>
              Las imágenes ilustrativas se pueden ampliar con la lupa.
            </small>
          </div>
        </div>
      )}
    </>
  );
}

export function SizeComparison({
  widthCm,
  heightCm,
}: {
  widthCm: number;
  heightCm: number;
}) {
  const [w, setW] = useState(widthCm ? String(widthCm) : '');
  const [h, setH] = useState(heightCm ? String(heightCm) : '');
  const [person, setPerson] = useState(170);
  const [context, setContext] = useState('persona');
  const width = Number(w),
    height = Number(h);
  const valid = width > 0 && height > 0 && Number.isFinite(width + height);
  const max = Math.max(person, valid ? height : 0, valid ? width * 1.4 : 0);
  return (
    <div className="pcs-split">
      <div
        className="pcs-scale-stage"
        data-context={context}
        role="img"
        aria-label={
          valid
            ? 'Comparación de un formato de ' +
              width +
              ' por ' +
              height +
              ' cm con una persona de ' +
              person +
              ' cm'
            : 'Persona referencial'
        }
      >
        <div
          className="pcs-scale-person"
          style={{ height: (person / max) * 85 + '%' }}
        >
          <PersonStanding aria-hidden="true" />
          <span>{person} cm</span>
        </div>
        {valid && (
          <div
            className="pcs-scale-object"
            style={{
              height: (height / max) * 85 + '%',
              aspectRatio: width / height,
            }}
          >
            <span>
              {width} × {height} cm
            </span>
          </div>
        )}
      </div>
      <div className="pcs-photo-inputs">
        <h3>Proporción en contexto</h3>
        <p>Compara las dimensiones del formato con una referencia ajustable.</p>
        <div className="pcs-tabs" role="group" aria-label="Contexto de escala">
          <button
            type="button"
            aria-pressed={context === 'persona'}
            onClick={() => setContext('persona')}
          >
            Persona
          </button>
          <button
            type="button"
            aria-pressed={context === 'pared'}
            onClick={() => setContext('pared')}
          >
            Pared
          </button>
          <button
            type="button"
            aria-pressed={context === 'vitrina'}
            onClick={() => setContext('vitrina')}
          >
            Vitrina
          </button>
        </div>
        <label>
          Ancho (cm)
          <input
            type="number"
            min="0.1"
            step="0.1"
            value={w}
            onChange={(e) => setW(e.target.value)}
          />
        </label>
        <label>
          Alto (cm)
          <input
            type="number"
            min="0.1"
            step="0.1"
            value={h}
            onChange={(e) => setH(e.target.value)}
          />
        </label>
        <Range
          label="Altura de referencia"
          min={145}
          max={200}
          value={person}
          unit=" cm"
          onChange={setPerson}
        />
        {!valid && (
          <small>
            Introduce las dimensiones reales para dibujar el formato.
          </small>
        )}
        <small>
          Una silueta y un rectángulo a escala relativa. Las medidas
          personalizadas no modifican la cotización.
        </small>
      </div>
    </div>
  );
}
