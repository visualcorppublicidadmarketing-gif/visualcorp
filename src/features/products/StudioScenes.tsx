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
const finishes: Record<string, string[]> = {
  tarjetas: ['Mate', 'Brillante', 'UV selectivo'],
  lonas: ['Mate', 'Brillante'],
  vinil: ['Mate', 'Brillante', 'Transparente'],
  'gorras-gabardina': ['Bordado', 'DTF'],
  'gorras-malla': ['DTF', 'Sublimación'],
};

export function MaterialSamples({ good, sku }: { good: Good; sku?: string }) {
  const ids = good.photos;
  const modes = Object.hasOwn(finishes, good.slug) ? finishes[good.slug] : [];
  const initial =
    sku === 'PF008' || sku === 'SV170'
      ? sku === 'SV170'
        ? 'UV selectivo'
        : 'Mate'
      : sku === 'PF004'
        ? 'Brillante'
        : modes[0] || 'Sin efecto';
  const [selected, setSelected] = useState(0);
  const [finish, setFinish] = useState(initial);
  const [zoom, setZoom] = useState(1);
  const [light, setLight] = useState(50);
  const highlight = finish === 'Brillante' || finish === 'UV selectivo';
  return (
    <div className="pcs-split">
      <div>
        <div
          className="pcs-material"
          role="img"
          aria-label={
            'Detalle ilustrativo de ' +
            good.name +
            ' con zoom ' +
            zoom +
            ' veces'
          }
          style={photoStyle(ids[selected], zoom)}
        >
          {highlight && (
            <span
              className={
                'pcs-reflection' +
                (finish === 'UV selectivo' ? ' pcs-selective' : '')
              }
              style={{ '--light': light + '%' } as CSSProperties}
            />
          )}
        </div>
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
      </div>
      <div className="pcs-photo-inputs">
        <h3>Observa los acabados</h3>
        <p>{good.text}</p>
        <div className="pcs-row">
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
        </div>
        {modes.length > 0 && (
          <div
            className="pcs-tabs"
            role="group"
            aria-label="Acabados disponibles en la guía"
          >
            {modes.map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={mode === finish}
                onClick={() => setFinish(mode)}
              >
                {mode}
              </button>
            ))}
          </div>
        )}
        {highlight && (
          <Range
            label="Posición de luz simulada"
            value={light}
            min={0}
            max={100}
            onChange={setLight}
          />
        )}
        <small>
          Imágenes ilustrativas ampliables. El reflejo simula el acabado y puede
          diferir de la muestra física.
        </small>
      </div>
    </div>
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
  const width = Number(w),
    height = Number(h);
  const valid = width > 0 && height > 0 && Number.isFinite(width + height);
  const max = Math.max(person, valid ? height : 0, valid ? width : 0);
  return (
    <div className="pcs-split">
      <div
        className="pcs-scale-stage"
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
        <h3>Referencia junto a una persona</h3>
        <p>Compara las dimensiones del formato en la misma escala.</p>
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
