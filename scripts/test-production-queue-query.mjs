import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QUEUE_FILTER_STATE,
  countActiveQueueFilters,
  extractUniqueCustomers,
  filterSortAndGroupQueueItems,
  matchesSmartQueueQuery,
} from '../src/lib/productionQueueQuery.ts';

const ITEMS = [
  {
    id: '1',
    code: 'VC-261224-C83CB3',
    title: 'Lona premium brillante 13 oz · 100 × 200 cm · Ojal grande',
    shortTitle: 'Lona cervezas cócteles',
    customer: 'Bar El Malecón',
    customerPhone: '0991112222',
    dueAt: null,
    dueKey: '',
    createdAt: '2026-12-24T16:45:00Z',
    status: 'ready',
    statusLabel: 'Lista para tomar',
    areaName: 'Diseño',
    stageName: 'Diseñar y preparar arte',
    ownerLabel: 'Sin responsable',
    overdue: false,
    priorityScore: 40,
    mediaItems: [{ fileName: 'Gemini_Generated_Image_66379c894197f444_IA_3x', caption: 'Adjunto POS', areaLabel: 'POS / Cliente' }],
    hasLots: false,
    lotStatus: null,
  },
  {
    id: '2',
    code: 'VC-261224-AB8F85',
    title: 'Vinil adhesivo brillante · 100 × 100 cm',
    shortTitle: 'Sticker cafetería',
    customer: 'Café Rápido',
    dueAt: '2026-12-23T15:00:00Z',
    dueKey: '2026-12-23',
    createdAt: '2026-12-24T16:30:00Z',
    status: 'blocked',
    statusLabel: 'Bloqueada',
    areaName: 'Impresión',
    stageName: 'Imprimir el trabajo',
    ownerLabel: 'Luis',
    overdue: true,
    priorityScore: 80,
    materialBlocked: true,
    mediaItems: [],
    hasLots: true,
    lotStatus: 'quality_check',
  },
  {
    id: '3',
    code: 'VC-261224-ZZ9999',
    title: 'Camiseta sublimada deportiva',
    shortTitle: 'Uniformes equipo',
    customer: 'Ángel Gómez',
    dueAt: '2026-12-24T18:00:00Z',
    dueKey: '2026-12-24',
    createdAt: '2026-12-24T12:00:00Z',
    status: 'in_progress',
    statusLabel: 'En curso',
    areaName: 'Sublimación',
    stageName: 'Sublimar',
    ownerLabel: 'María',
    overdue: false,
    priorityScore: 55,
    thumbUrl: 'https://example.test/rip.webp',
    hasLots: true,
    lotStatus: 'ready_for_delivery',
  },
];

describe('productionQueueQuery', () => {
  it('matches codes, customers without accents, advisor short titles, dimensions, and attached image names', () => {
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'VC-261224-C83CB3'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'c83cb3'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'lona 100x200'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'cervezas cocteles'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'Gemini_Generated_Image'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[2], 'angel gomez'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[1], 'vencido material'), true);
    assert.equal(matchesSmartQueueQuery(ITEMS[0], 'camiseta'), false);
  });

  it('filters by media, date, customer, and lot status', () => {
    const withMedia = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, mediaFilter: 'with_media' },
      '2026-12-24',
    );
    assert.deepEqual(withMedia.filtered.map((x) => x.id), ['1', '3']);

    const withoutMedia = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, mediaFilter: 'without_media' },
      '2026-12-24',
    );
    assert.deepEqual(withoutMedia.filtered.map((x) => x.id), ['2']);

    const undated = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, dateFilter: 'undated' },
      '2026-12-24',
    );
    assert.deepEqual(undated.filtered.map((x) => x.id), ['1']);

    const overdue = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, dateFilter: 'overdue' },
      '2026-12-24',
    );
    assert.deepEqual(overdue.filtered.map((x) => x.id), ['2']);

    const qualityLot = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, lotFilter: 'quality_check' },
      '2026-12-24',
    );
    assert.deepEqual(qualityLot.filtered.map((x) => x.id), ['2']);

    const byCustomer = filterSortAndGroupQueueItems(
      ITEMS,
      { ...DEFAULT_QUEUE_FILTER_STATE, customerFilter: 'Café Rápido' },
      '2026-12-24',
    );
    assert.deepEqual(byCustomer.filtered.map((x) => x.id), ['2']);
  });

  it('sorts by recent, priority, due_asc, customer_asc, and title_asc', () => {
    assert.deepEqual(
      filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, sortBy: 'recent' }, '2026-12-24').filtered.map((x) => x.id),
      ['1', '2', '3'],
    );
    assert.deepEqual(
      filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, sortBy: 'priority' }, '2026-12-24').filtered.map((x) => x.id),
      ['2', '3', '1'],
    );
    assert.deepEqual(
      filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, sortBy: 'due_asc' }, '2026-12-24').filtered.map((x) => x.id),
      ['2', '3', '1'],
    );
    assert.deepEqual(
      filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, sortBy: 'customer_asc' }, '2026-12-24').filtered.map((x) => x.id),
      ['3', '1', '2'],
    );
    assert.deepEqual(
      filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, sortBy: 'title_asc' }, '2026-12-24').filtered.map((x) => x.id),
      ['1', '2', '3'],
    );
  });

  it('groups by date, customer, lot, area, and status and extracts unique customers', () => {
    const byDate = filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, groupBy: 'date' }, '2026-12-24');
    assert.deepEqual(byDate.groups.map((g) => g.label), ['Vencidos', 'Hoy', 'Sin fecha programada']);

    const byLot = filterSortAndGroupQueueItems(ITEMS, { ...DEFAULT_QUEUE_FILTER_STATE, groupBy: 'lot' }, '2026-12-24');
    assert.equal(byLot.groups.length, 3);

    assert.deepEqual(extractUniqueCustomers(ITEMS), ['Ángel Gómez', 'Bar El Malecón', 'Café Rápido']);
    assert.equal(countActiveQueueFilters(DEFAULT_QUEUE_FILTER_STATE), 0);
    assert.equal(countActiveQueueFilters({ ...DEFAULT_QUEUE_FILTER_STATE, query: 'lona', groupBy: 'customer' }), 2);
  });
});
