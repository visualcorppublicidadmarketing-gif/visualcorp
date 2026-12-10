import { ArrowUpRight, Box, Eraser, Layers3, Printer, Scissors, Smartphone, Tag, Type, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import './tools-hub-page.css';

export function ToolsHubPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="CENTRO DE UTILIDADES"
        title="Herramientas"
        description="Utilidades internas de diseño y producción reunidas en un solo lugar."
      />
      <section className="tools-hub" aria-label="Herramientas disponibles">
        <div className="tools-hub__intro">
          <div><span className="tools-hub__intro-icon"><Wrench size={18} aria-hidden="true" /></span><p>Las herramientas que creemos para Visual Corp aparecerán aquí.</p></div>
          <span className="tools-hub__count">6 disponibles</span>
        </div>
        <div className="tools-hub__grid">
          <Link className="tools-hub__card" to="/operaciones/herramientas/etiquetas">
            <div
              className="tools-hub__card-art"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 45%, rgba(229, 0, 126, 0.38), transparent 65%), linear-gradient(140deg, #1b1124, #0f101a)',
                color: '#f48fd0',
              }}
            >
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing" style={{ transform: 'none' }}>
                <Tag size={70} strokeWidth={1.15} />
              </div>
              <span className="tools-hub__art-tag"><Scissors size={12} /> Planchas + SignMaster SVG</span>
            </div>
            <div className="tools-hub__card-content">
              <div>
                <span className="tools-hub__status"><i /> Disponible · Nuevo</span>
                <h2>Etiquetas y planchas</h2>
                <p>Calcula planchas 90×90 o medidas internas personalizadas, sube PNG y genera trazado de corte SignMaster.</p>
              </div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/quitar-fondo">
            <div
              className="tools-hub__card-art"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 45%, rgba(16, 185, 129, 0.34), transparent 65%), linear-gradient(140deg, #0f2222, #0d131d)',
                color: '#6ee7b7',
              }}
            >
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing" style={{ transform: 'none' }}>
                <Eraser size={70} strokeWidth={1.15} />
              </div>
              <span className="tools-hub__art-tag"><Layers3 size={12} /> PNG + IA WebGPU + ZIP</span>
            </div>
            <div className="tools-hub__card-content">
              <div>
                <span className="tools-hub__status"><i /> Disponible · Nuevo</span>
                <h2>PNG y quitafondos por lote</h2>
                <p>Convierte JPG o WebP a PNG transparente con IA local en el navegador y descarga individual o en ZIP.</p>
              </div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/solidos-3d">
            <div className="tools-hub__card-art" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing"><Box size={76} strokeWidth={1.05} /></div>
              <span className="tools-hub__art-tag"><Layers3 size={12} /> GLB · OBJ · STL</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible</span><h2>Editor 3D</h2><p>Crea, transforma y exporta modelos con Mesh Editor.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/generador-cajas">
            <div className="tools-hub__card-art" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing"><Box size={76} strokeWidth={1.05} /></div>
              <span className="tools-hub__art-tag"><Layers3 size={12} /> 3D + SVG + DXF</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible</span><h2>Generador de cajas</h2><p>Define medidas, grosor y tipo de ensamble; revisa el modelo y descarga el plano vectorial.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/monogramas">
            <div className="tools-hub__card-art tools-hub__card-art--monogram" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <span className="tools-hub__monogram-glyph">A<span>María</span></span>
              <span className="tools-hub__art-tag"><Type size={12} /> 3D + SVG + JSON</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible · V1</span><h2>Editor de monogramas</h2><p>Combina textos independientes, colócalos en el editor 2D y previsualiza la extrusión 3D.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/control-impresora">
            <div
              className="tools-hub__card-art"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 45%, rgba(28, 176, 246, 0.36), transparent 65%), linear-gradient(140deg, #101d32, #0d1220)',
                color: '#56d1ff',
              }}
            >
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing" style={{ transform: 'none' }}>
                <Printer size={72} strokeWidth={1.15} />
              </div>
              <span className="tools-hub__art-tag"><Smartphone size={12} /> Web + QR + APK</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible</span><h2>Control</h2><p>Visual Corp Control para impresoras (LETOP, Galaxy, PrintExp y más), cola de artes WebP y flota desde la web o celular.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
        </div>
      </section>
    </AppFrame>
  );
}
