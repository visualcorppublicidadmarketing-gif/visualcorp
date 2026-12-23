import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attributeCampaignResults,
  buildFormatAdaptationChecklist,
  filterReusableAssets,
  getUpcomingCommercialOpportunities,
  validateBrandIdentityConsistency,
} from '../src/lib/suite/marketingIntelligence.ts';
import {
  analyzeQuoteFunnelDropoff,
  buildPublicOrderTrackingSummary,
  buildRecoverableQuoteLink,
  comparePublicProducts,
  parseRecoverableQuoteToken,
} from '../src/lib/suite/publicChannelIntelligence.ts';

test('Marketing: atribución, biblioteca, formatos, identidad Visual Corp vs Gigaprint y oportunidades', () => {
  const attr = attributeCampaignResults([{ id: 'c1', name: 'Navidad', postsCount: 4, leadsCount: 20, salesCount: 5, salesAmount: 500 }]);
  assert.equal(attr[0].conversionPct, 25);

  const filtered = filterReusableAssets(
    [
      { id: 'a1', title: 'Arte A', brand: 'gigaprint', approved: true },
      { id: 'a2', title: 'Arte B', brand: 'gigaprint', approved: false },
    ],
    { brand: 'gigaprint' },
  );
  assert.equal(filtered.length, 1);

  assert.equal(buildFormatAdaptationChecklist('feed').length, 3);

  const crossed = validateBrandIdentityConsistency({
    brand: 'gigaprint',
    text: 'Escríbenos a Visual Corp al 0967872396',
    logoAsset: 'visualcorp-logo.png',
    accentHex: '#ec4899',
  });
  assert.equal(crossed.valid, false);
  assert.equal(crossed.issues.length, 4);

  const okGiga = validateBrandIdentityConsistency({
    brand: 'gigaprint',
    text: 'Gigaprint · +593 99 316 2667',
    logoAsset: 'gigaprint-wordmark.png',
    accentHex: '#ea580c',
  });
  assert.equal(okGiga.valid, true);

  const opps = getUpcomingCommercialOpportunities(
    [{ id: 'e1', title: 'San Valentín', dateIso: '2026-12-30T00:00:00Z', prepLeadDays: 14 }],
    '2026-12-23T00:00:00Z',
  );
  assert.equal(opps[0].startPrepNow, true);
});

test('Página pública: enlaces recuperables, seguimiento autorizado, comparador y abandonos', () => {
  const link = buildRecoverableQuoteLink({
    baseUrl: 'https://visualcorp-suite.vercel.app',
    quoteCode: 'COT-10',
    token: 'tok-abcdef12',
    expiresAtIso: '2026-12-30T00:00:00Z',
  });
  const parsed = parseRecoverableQuoteToken(new URL(link).search, '2026-12-23T00:00:00Z');
  assert.equal(parsed.valid, true);
  assert.equal(parsed.quoteCode, 'COT-10');

  const expired = parseRecoverableQuoteToken(new URL(link).search, '2027-01-10T00:00:00Z');
  assert.equal(expired.valid, false);
  assert.equal(expired.expired, true);

  const tracking = buildPublicOrderTrackingSummary({ sale_code: 'VC-50', public_stage: 'production', internal_cost: 999 });
  assert.equal('internal_cost' in tracking, false);
  assert.equal(tracking.publicStage, 'Producción');

  assert.equal(comparePublicProducts([{ id: 'p1', name: 'Lona' }]).length, 1);

  const funnel = analyzeQuoteFunnelDropoff([
    { step: 'Producto', users: 100 },
    { step: 'Medidas', users: 55 },
    { step: 'Contacto', users: 45 },
  ]);
  assert.equal(funnel.biggestDropoffStep, 'Medidas');
});
