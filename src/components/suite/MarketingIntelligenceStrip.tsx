import React, { useMemo, useState } from 'react';
import { CalendarDays, ShieldAlert } from 'lucide-react';
import {
  buildFormatAdaptationChecklist,
  validateBrandIdentityConsistency,
} from '../../lib/suite/marketingIntelligence.ts';
import './suite-intelligence.css';

export function MarketingIntelligenceStrip() {
  const [brand, setBrand] = useState<'visual_corp' | 'gigaprint'>('visual_corp');
  const [copy, setCopy] = useState('');
  const [logoName, setLogoName] = useState('');
  const [masterFormat, setMasterFormat] = useState<'story' | 'feed' | 'square' | 'ad'>('feed');

  const check = useMemo(
    () => validateBrandIdentityConsistency({ brand, text: copy, logoAsset: logoName }),
    [brand, copy, logoName],
  );
  const adaptations = useMemo(() => buildFormatAdaptationChecklist(masterFormat), [masterFormat]);

  return (
    <details className="vc-intel-strip">
      <summary>
        <ShieldAlert size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Control de identidad Visual Corp / Gigaprint y formatos</span>
        <span className={`vc-intel-badge${check.valid ? ' is-ok' : ' is-danger'}`}>
          {check.valid ? 'Marca consistente' : `${check.issues.length} alerta(s)`}
        </span>
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><ShieldAlert size={13} aria-hidden="true" /> Validador pre-publicación</h4>
          <div className="vc-intel-controls">
            <label>
              <span>Marca</span>
              <select value={brand} onChange={(e) => setBrand(e.target.value as 'visual_corp' | 'gigaprint')}>
                <option value="visual_corp">Visual Corp</option>
                <option value="gigaprint">Gigaprint</option>
              </select>
            </label>
            <label>
              <span>Archivo de logo</span>
              <input type="text" value={logoName} onChange={(e) => setLogoName(e.target.value)} placeholder="Ej. gigaprint-wordmark.png" />
            </label>
          </div>
          <div className="vc-intel-controls">
            <label>
              <span>Texto / contacto a publicar</span>
              <textarea rows={2} value={copy} onChange={(e) => setCopy(e.target.value)} placeholder="Pega el caption o teléfono para validar…" />
            </label>
          </div>
          {check.valid ? (
            <p className="vc-intel-muted">Sin cruces detectados entre Visual Corp y Gigaprint.</p>
          ) : (
            <ul className="vc-intel-list">
              {check.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="vc-intel-card">
          <h4><CalendarDays size={13} aria-hidden="true" /> Adaptación de formatos</h4>
          <div className="vc-intel-controls">
            <label>
              <span>Formato base</span>
              <select value={masterFormat} onChange={(e) => setMasterFormat(e.target.value as 'story' | 'feed' | 'square' | 'ad')}>
                <option value="feed">Publicación 4:5</option>
                <option value="story">Historia 9:16</option>
                <option value="square">Cuadrado 1:1</option>
                <option value="ad">Anuncio horizontal</option>
              </select>
            </label>
          </div>
          <ul className="vc-intel-list">
            {adaptations.map((target) => (
              <li key={target.key}>
                <span>{target.label} ({target.dimensions})</span>
                <small className="vc-intel-muted">{target.safeZone}</small>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
