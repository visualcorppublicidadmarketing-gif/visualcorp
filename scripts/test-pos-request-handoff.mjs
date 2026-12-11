import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const posSource = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const inboxMigration = await readFile(new URL('../supabase/migrations/20261022154601_visualcorp_core_inventory_sales.sql', import.meta.url), 'utf8');
const accessMigration = await readFile(new URL('../supabase/migrations/20261023215919_visualcorp_editable_access_profiles.sql', import.meta.url), 'utf8');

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
  const lookupEnd = posSource.indexOf("if (!active || error || !req) return;", lookupStart);
  assert.ok(lookupEnd > lookupStart, 'the request lookup must be bounded before it is applied');
  const lookup = posSource.slice(lookupStart, lookupEnd);
  assert.match(lookup, /\.from\('public_requests'\)[\s\S]*?\.eq\('id',\s*fromRequest\)/, 'the lookup must select the request by its inbox id');
  assert.doesNotMatch(lookup, /\.eq\('organization_id'/, 'the global inbox lookup cannot filter by a missing organization_id');
});
