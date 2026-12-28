import { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Crosshair, ExternalLink, MapPin } from 'lucide-react';
import { buildGoogleMapsPinUrl } from '../../lib/posSalePresentation';

const DEFAULT_CENTER: [number, number] = [-79.5941, -2.134]; // Milagro, Ecuador

export interface FreeMapPinValue {
  latitude: string;
  longitude: string;
  mapsUrl: string;
}

interface FreeMapPinPickerProps {
  latitude?: string;
  longitude?: string;
  onPick: (value: FreeMapPinValue) => void;
}

export function FreeMapPinPicker({ latitude = '', longitude = '', onPick }: FreeMapPinPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<MapLibreMarker | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const parsedLat = Number(String(latitude).trim());
  const parsedLng = Number(String(longitude).trim());
  const hasCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && latitude !== '' && longitude !== '';
  const generatedUrl = hasCoords ? buildGoogleMapsPinUrl(parsedLat, parsedLng) : '';

  const emitPin = (lat: number, lng: number) => {
    const latStr = lat.toFixed(6);
    const lngStr = lng.toFixed(6);
    onPickRef.current({
      latitude: latStr,
      longitude: lngStr,
      mapsUrl: buildGoogleMapsPinUrl(latStr, lngStr),
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      setWorkerUrl(workerUrl);
    } catch {
      // Worker may already be registered
    }

    const startCenter: [number, number] = hasCoords ? [parsedLng, parsedLat] : DEFAULT_CENTER;
    const map = new MapLibreMap({
      container: el,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap',
          },
        },
        layers: [
          {
            id: 'osm-tiles',
            type: 'raster',
            source: 'osm',
          },
        ],
      },
      center: startCenter,
      zoom: hasCoords ? 16 : 14,
    });

    map.getCanvas().style.cursor = 'crosshair';
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    const placeMarker = (lat: number, lng: number) => {
      if (!markerRef.current) {
        markerRef.current = new MapLibreMarker({ color: '#c026d3', draggable: true })
          .setLngLat([lng, lat])
          .addTo(map);
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current?.getLngLat();
          if (pos) emitPin(pos.lat, pos.lng);
        });
      } else {
        markerRef.current.setLngLat([lng, lat]);
      }
    };

    if (hasCoords) {
      placeMarker(parsedLat, parsedLng);
    }

    map.on('click', (event) => {
      const { lat, lng } = event.lngLat;
      placeMarker(lat, lng);
      emitPin(lat, lng);
    });

    mapRef.current = map;
    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Intentionally initialize once per mount; external coordinate updates sync in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasCoords) return;
    if (!markerRef.current) {
      markerRef.current = new MapLibreMarker({ color: '#c026d3', draggable: true })
        .setLngLat([parsedLng, parsedLat])
        .addTo(map);
      markerRef.current.on('dragend', () => {
        const pos = markerRef.current?.getLngLat();
        if (pos) emitPin(pos.lat, pos.lng);
      });
    } else {
      const cur = markerRef.current.getLngLat();
      if (Math.abs(cur.lat - parsedLat) > 0.00001 || Math.abs(cur.lng - parsedLng) > 0.00001) {
        markerRef.current.setLngLat([parsedLng, parsedLat]);
        map.easeTo({ center: [parsedLng, parsedLat], zoom: Math.max(map.getZoom(), 15) });
      }
    }
  }, [hasCoords, parsedLat, parsedLng]);

  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Este navegador no permite obtener la ubicación automática.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude: lat, longitude: lng } = position.coords;
        emitPin(lat, lng);
        mapRef.current?.easeTo({ center: [lng, lat], zoom: 16 });
      },
      () => {
        setLocating(false);
        setGeoError('No se pudo obtener tu ubicación. Toca el mapa para fijar el pin.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="pos-free-map-picker">
      <div className="pos-free-map-toolbar">
        <span className="pos-free-map-hint">
          <MapPin size={13} aria-hidden="true" />
          Toca el mapa o arrastra el pin para fijar coordenadas
        </span>
        <button
          type="button"
          className="button button-outline pos-free-map-locate-btn"
          disabled={locating}
          onClick={handleLocateMe}
        >
          <Crosshair size={13} aria-hidden="true" />
          {locating ? 'Ubicando…' : 'Mi ubicación'}
        </button>
      </div>
      <div ref={containerRef} className="pos-free-map-canvas" aria-label="Mapa libre para seleccionar ubicación" />
      {geoError && <p className="pos-free-map-error" role="status">{geoError}</p>}
      {hasCoords && (
        <div className="pos-free-map-footer">
          <span className="tabular-num">
            {parsedLat.toFixed(6)}, {parsedLng.toFixed(6)}
          </span>
          {generatedUrl && (
            <a href={generatedUrl} target="_blank" rel="noreferrer" className="pos-inline-link-btn">
              Abrir en Google Maps <ExternalLink size={11} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
