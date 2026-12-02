import {
  ArrowUpRight,
  Box,
  Download,
  ExternalLink,
  Layers3,
  Printer,
  Shapes,
  Smartphone,
  Type,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppFrame, PageHeading } from '../../app/layout';
import './tools-hub-page.css';

export function ToolsHubPage() {
  return (
    <AppFrame area="operations">
      <PageHeading
        eyebrow="CENTRO DE UTILIDADES"
        title="Herramientas"
        description="Utilidades internas de diseño, modelado 3D y control de impresión de Visual Corp reunidas en un solo lugar."
      />
      <section className="tools-hub" aria-label="Herramientas disponibles">
        <div className="tools-hub__intro">
          <div>
            <span className="tools-hub__intro-icon"><Wrench size={18} aria-hidden="true" /></span>
            <p>Las utilidades internas de diseño, fabricación e impresión de Visual Corp están reunidas aquí.</p>
          </div>
          <span className="tools-hub__count">6 disponibles</span>
        </div>
        <div className="tools-hub__grid">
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
          <Link className="tools-hub__card" to="/operaciones/herramientas/vector-modelo">
            <div className="tools-hub__card-art tools-hub__card-art--vector" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__vector-glyph"><Layers3 size={72} strokeWidth={1.1} /></div>
              <span className="tools-hub__art-tag"><Layers3 size={12} /> SVG + 2D + 3D</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible</span><h2>Importador vectorial 2D y 3D</h2><p>Importa archivos SVG, organiza piezas por capas y genera un modelo listo para extrusión y guardado.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/solidos-3d">
            <div className="tools-hub__card-art tools-hub__card-art--solids" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__solids-glyph"><Shapes size={72} strokeWidth={1.1} /></div>
              <span className="tools-hub__art-tag"><Shapes size={12} /> 3D + Booleanas</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible</span><h2>Modelador paramétrico 3D</h2><p>Combina primitivas con medidas exactas, snap entre piezas y operaciones booleanas de unión o resta.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/operaciones/herramientas/control-impresora">
            <div className="tools-hub__card-art tools-hub__card-art--printer" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing" style={{ transform: 'none' }}>
                <Printer size={72} strokeWidth={1.15} />
              </div>
              <span className="tools-hub__art-tag"><Smartphone size={12} /> Web + TV Taller + Windows</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible · v2.3.2</span><h2>Control de Impresoras</h2><p>Control multi-impresora (LETOP, Galaxy, PrintExp), nombre personalizado por PC, radar de mermas, rollo cargado, checklist de turno y diagnóstico de hardware.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
          <Link className="tools-hub__card" to="/admin/aplicaciones">
            <div className="tools-hub__card-art tools-hub__card-art--apps" aria-hidden="true">
              <div className="tools-hub__art-grid" />
              <div className="tools-hub__box-drawing" style={{ transform: 'none' }}>
                <Download size={72} strokeWidth={1.15} />
              </div>
              <span className="tools-hub__art-tag"><Download size={12} /> Windows v2.3.2 + Celular</span>
            </div>
            <div className="tools-hub__card-content">
              <div><span className="tools-hub__status"><i /> Disponible · v2.3.2</span><h2>Apps descargables (Windows y Celular)</h2><p>Descarga el instalador Windows «Visual Corp Impresoras» con auto-actualización y el mando móvil con QR por sucursal.</p></div>
              <span className="tools-hub__open"><span>Abrir herramienta</span><ArrowUpRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>
        </div>
        <footer className="tools-hub__footer">
          <span>Visual Corp · Ecosistema de Taller</span>
          <div className="tools-hub__footer-links">
            <Link to="/">
              Página Visual Corp <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
            <a href="https://estebanico.com" target="_blank" rel="noreferrer">
              Desarrollado por Esteban Nicola · estebanico.com <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>
        </footer>
      </section>
    </AppFrame>
  );
}
