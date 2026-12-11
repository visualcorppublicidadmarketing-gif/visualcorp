import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { preparePOSPublicRequestLines } from '../src/lib/posPublicRequest.ts';

const posSource = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const inboxMigration = await readFile(new URL('../supabase/migrations/20261022154601_visualcorp_core_inventory_sales.sql', import.meta.url), 'utf8');
const accessMigration = await readFile(new URL('../supabase/migrations/20261126170131_crm_follow_up_workspace.sql', import.meta.url), 'utf8');

test('public request handoff uses the global inbox id and leaves authorization to crm.view RLS', () => {
  const tableStart = inboxMigration.indexOf('create table public.public_requests (');
  assert.notEqual(tableStart, -1, 'the original schema must define the public request inbox');
  const tableEnd = inboxMigration.indexOf('\n);', tableStart);
  assert.ok(tableEnd > tableStart, 'the public request table definition must be complete');
  const tableDefinition = inboxMigration.slice(tableStart, tableEnd);
  assert.doesNotMatch(tableDefinition, /\borganization_id\b/i, 'the inbox is global and has no organization_id');

  const policyStart = accessMigration.indexOf('create policy public_requests_staff_read');
  assert.notEqual(policyStart, -1, 'the current staff read policy must remain defined');
  const policyEnd = accessMigration.indexOf(';', policyStart);
  const readPolicy = accessMigration.slice(policyStart, policyEnd);
  assert.match(readPolicy, /has_visualcorp_access\([^;]*'crm'\s*,\s*'view'/i, 'authenticated request reads remain protected by crm.view');

  const lookupStart = posSource.indexOf("const fromRequest = entryParams.get('fromRequest');");
  assert.notEqual(lookupStart, -1, 'the POS request handoff effect must exist');
  const lookupEnd = posSource.indexOf('const copyQuickProductWhatsApp', lookupStart);
  assert.ok(lookupEnd > lookupStart, 'the request lookup must be bounded before it is applied');
  const lookup = posSource.slice(lookupStart, lookupEnd);
  assert.match(lookup, /\.from\('public_requests'\)[\s\S]*?\.eq\('id',\s*fromRequest\)/, 'the lookup must select the request by its inbox id');
  assert.doesNotMatch(lookup, /\.eq\('organization_id'/, 'the global inbox lookup cannot filter by a missing organization_id');
  assert.match(lookup, /pendingSaleRecoveryMode[\s\S]*saleAssetsRecoveryStatus/, 'the handoff must wait for durable recovery to finish');
  assert.match(lookup, /loadingRequestRef/, 'an in-flight lookup must not race a duplicate request');
  assert.match(lookup, /prepared\.unimportedCount/, 'an incomplete catalog match must block the whole import');
  assert.match(lookup, /setCart\(prepared\.cartLines\)/, 'a valid request must replace rather than merge with the existing cart');
  assert.ok(lookup.indexOf('prepared.unimportedCount') < lookup.indexOf("setCommercialMode('quote')"), 'all request lines must validate before any checkout state changes');
  assert.doesNotMatch(lookup, /customerId:\s*req\.customer_id\s*\|\|\s*current\.customerId/, 'the request must not inherit an unrelated customer');
  assert.ok(/requestHandoffError\s*&&\s*<UiNotice/.test(posSource) && posSource.includes('Reintentar importación'), 'the advisor must see a retry action for blocked imports');
  assert.ok(/setRequestHandoffError\('[^']*(?:No se pudo consultar|No encontramos)[^']*'\)/.test(lookup), 'lookup failures must be shown to the advisor');
  assert.ok(/catch\s*\{[\s\S]*?setRequestHandoffError\(/.test(lookup), 'unexpected lookup errors must not be swallowed');
  assert.match(lookup, /appliedRequestRef\.current\s*=\s*fromRequest/, 'the request id must be marked only after a successful atomic import');
  assert.ok(lookup.indexOf('appliedRequestRef.current = fromRequest') > lookup.indexOf('setCart(prepared.cartLines)'), 'the request id must not be marked before its cart is applied');
});

test('public request importer normalizes cm and m and rejects partially imported requests', () => {
  const catalog = [{ id: 'area-product', source_key: 'lona', sku: 'LONA', name: 'Lona', family: 'Lonas', mode: 'area', price: 45, unit: 'm²' }];
  const meters = preparePOSPublicRequestLines({ quote_data: { request: { items: [{ productId: 'lona', width: 2, height: 3, measurementUnit: 'm', quantity: 1 }] } } }, catalog, {});
  const centimeters = preparePOSPublicRequestLines({ quote_data: { request: { items: [{ productId: 'lona', width: 200, height: 300, measurementUnit: 'cm', quantity: 1 }] } } }, catalog, {});

  for (const result of [meters, centimeters]) {
    assert.equal(result.cartLines.length, 1);
    assert.equal(result.cartLines[0].widthCm, 200);
    assert.equal(result.cartLines[0].heightCm, 300);
    assert.equal(result.cartLines[0].areaTotal, 6);
    assert.equal(result.cartLines[0].total, 270);
    assert.equal(result.unimportedCount, 0);
  }

  const partial = preparePOSPublicRequestLines({ quote_data: { request: { items: [
    { productId: 'lona', width: 2, height: 3, measurementUnit: 'm', quantity: 1 },
    { productName: 'Sin precio ni catálogo', quantity: 1 },
  ] } } }, catalog, {});
  assert.equal(partial.rawItems.length, 2);
  assert.equal(partial.cartLines.length, 1);
  assert.equal(partial.unimportedCount, 1);
});
