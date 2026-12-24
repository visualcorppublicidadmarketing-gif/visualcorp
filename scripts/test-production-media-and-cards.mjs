import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  areaLabelForCode,
  formatMediaByteSize,
  mergeJobMediaItems,
  parseWorkOrderTitle,
  resolveSessionAuthorName,
  validateJobMediaFile,
} from '../src/lib/productionJobMediaModel.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('productionJobMediaModel', () => {
  it('cleans verbose POS titles and strips internal pricing noise', () => {
    const first = parseWorkOrderTitle(
      'Diseñar y preparar arte · Vinil adhesivo brillante (premium) · 100 × 100 cm · 1 pieza · 1 m² c/u · 1 m² facturados · Corporativo · m² 7.0000 · Archivo listo · sin costo por línea',
      'Diseñar y preparar arte',
    );
    assert.equal(first.headline, 'Vinil adhesivo brillante (premium)');
    assert.deepEqual(first.specs, ['100 × 100 cm', '1 pieza', 'Archivo listo']);

    const second = parseWorkOrderTitle(
      'Diseñar y preparar arte · Lona premium brillante 13 oz (tejido 500 × 500) · 100 × 100 cm · 1 pieza · 1 m² c/u · 1 m² facturados · Corporativo · m² 9.0000 · Adaptación de arte · $5,00 por línea',
      'Diseñar y preparar arte',
    );
    assert.equal(second.headline, 'Lona premium brillante 13 oz (tejido 500 × 500)');
    assert.deepEqual(second.specs, ['100 × 100 cm', '1 pieza', 'Adaptación de arte']);
  });

  it('merges and deduplicates media across uploaded gallery, artwork proof, and RIP thumbnail', () => {
    const merged = mergeJobMediaItems({
      uploaded: [
        {
          id: 'm1',
          source: 'job_media',
          url: 'https://example.test/a.webp',
          fileName: 'whatsapp.webp',
          mimeType: 'image/webp',
          caption: 'Referencia del cliente',
          areaCode: 'ASE',
          areaLabel: 'Asesoría',
          uploadedByName: 'Ana Pérez',
          createdAt: '2026-12-24T12:00:00Z',
          canDelete: true,
        },
      ],
      artworkProofUrl: 'https://example.test/a.webp', // duplicate URL
      ripThumbUrl: 'https://example.test/rip.webp',
      ripMaterialCode: 'lona_13oz',
      ripStatus: 'printed',
      jobTitle: 'Lona 13oz',
    });

    assert.equal(merged.length, 2);
    assert.equal(merged[0].areaLabel, 'Asesoría');
    assert.equal(merged[1].areaLabel, 'RIP');
    assert.match(merged[1].caption, /Impreso en RIP/);
    assert.match(merged[1].caption, /LONA 13OZ/);
  });

  it('validates media type and size limits', () => {
    assert.equal(validateJobMediaFile({ name: 'a.webp', size: 1024, type: 'image/webp' }), null);
    assert.match(validateJobMediaFile({ name: 'a.pdf', size: 1024, type: 'application/pdf' }) || '', /PNG, JPG, WebP o GIF/);
    assert.match(validateJobMediaFile({ name: 'big.png', size: 11 * 1024 * 1024, type: 'image/png' }) || '', /10 MB/);
    assert.match(validateJobMediaFile({ name: 'empty.png', size: 0, type: 'image/png' }) || '', /vacío/);
  });

  it('resolves area labels, byte sizes, and automatic Google session author names', () => {
    assert.equal(areaLabelForCode('ASE'), 'Asesoría');
    assert.equal(areaLabelForCode('DIS'), 'Diseño');
    assert.equal(formatMediaByteSize(512), '512 B');
    assert.equal(formatMediaByteSize(2048), '2 KB');
    assert.equal(formatMediaByteSize(2 * 1024 * 1024), '2.0 MB');
    assert.equal(resolveSessionAuthorName({ email: 'a@b.com', user_metadata: { full_name: 'Esteban Vera' } }), 'Esteban Vera');
    assert.equal(resolveSessionAuthorName({ email: 'diseno@visualcorp.ec' }), 'diseno@visualcorp.ec');
  });
});

describe('Shared production views rule invariants', () => {
  it('ensures ProductionCoordinationPage reuses DefaultQueueCard without custom renderCard', () => {
    const coordSource = fs.readFileSync(
      path.join(ROOT, 'src/pages/operations/ProductionCoordinationPage.tsx'),
      'utf8',
    );
    assert.equal(coordSource.includes('renderCard={'), false, 'Coordination must not bypass DefaultQueueCard');
    assert.equal(coordSource.includes('renderQueueCard'), false, 'Dead renderQueueCard must be removed');
    assert.equal(coordSource.includes('useProductionJobMediaBatch'), true);
  });

  it('ensures ProductionQueueViews renders QueueSignals once per card and has no water drop emoji', () => {
    const viewsSource = fs.readFileSync(
      path.join(ROOT, 'src/pages/operations/ProductionQueueViews.tsx'),
      'utf8',
    );
    const defaultCardSection = viewsSource.slice(
      viewsSource.indexOf('function DefaultQueueCard'),
      viewsSource.indexOf('export function ProductionQueueViews'),
    );
    const signalMatches = defaultCardSection.match(/<QueueSignals\b/g) || [];
    assert.equal(signalMatches.length, 1, 'QueueSignals must render exactly once in DefaultQueueCard');
    assert.equal(viewsSource.includes('💧'), false, 'Water drop emoji must be replaced with Lucide icon');
    assert.equal(viewsSource.includes('Bloqueado por material'), false, 'Replace jargon with Falta material');
    assert.equal(viewsSource.includes('Falta material'), true);
    assert.equal(viewsSource.includes('ProductionMediaLightbox'), true);
  });
});
