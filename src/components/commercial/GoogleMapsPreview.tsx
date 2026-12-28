import React, { useEffect, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { normalizeGoogleMapsUrl } from '../../lib/maps';
import './commercial-components.css';

function queryFromUrl(url: URL | null) {
  if (!url) return '';
  const params = url.searchParams; const direct = params.get('q') || params.get('query') || params.get('destination');
  if (direct) return direct;
  const coord = url.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) || url.href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  return coord ? `${coord[1]},${coord[2]}` : '';
}
export function GoogleMapsPreview({ url = '', address = '', coordinates = '' }: { url?: string; address?: string; coordinates?: string }) {
  const normalizedUrl = normalizeGoogleMapsUrl(url);
  const parsed = normalizedUrl ? new URL(normalizedUrl) : null;
  const [resolved, setResolved] = useState({ url: '', coordinates: '' });
  useEffect(() => {
    if (!normalizedUrl || !parsed || parsed.hostname !== 'maps.app.goo.gl') return;
    const controller = new AbortController();
    fetch(`/api/resolve-map-link?url=${encodeURIComponent(normalizedUrl)}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.coordinates) setResolved({ url: normalizedUrl, coordinates: data.coordinates }); })
      .catch(() => {});
    return () => controller.abort();
  }, [normalizedUrl]);
  const query = queryFromUrl(parsed) || coordinates || (resolved.url === normalizedUrl ? resolved.coordinates : '') || address.trim();
  if (!query && !url.trim()) return null;
  return <section className="commercial-map-preview" aria-label="Vista previa de ubicación">
    {query ? <iframe title={`Mapa: ${address || query}`} src={`https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade"/> : <div className="commercial-map-fallback"><MapPin size={18}/><span>Google Maps oculta el destino en este enlace corto. Ábrelo para ver la ubicación.</span></div>}
    {parsed && <a href={parsed.href} target="_blank" rel="noreferrer"><MapPin size={14}/> Abrir en Google Maps <ExternalLink size={13}/></a>}
  </section>;
}
