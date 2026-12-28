import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { normalizePOSWorkMetadata } from '../src/lib/posOrderMetadata.ts';

test('preserva toda la ficha de trabajo y el permiso de guardar ubicación al aparcar y recuperar', () => {
  const metadata = {
    workOrderShortName: 'Instalación letrero',
    selectedWorkAreas: ['print', 'structure', 'install'],
    structureSpecs: { dimensions: '2 x 1 m', structureType: 'marco', materials: 'metal', notes: 'Revisar anclajes' },
    installNotes: 'Acceso lateral',
    saveLocationToCustomer: false,
    clientBriefHtml: '<p>Instrucciones aprobadas</p>',
  };
  assert.deepEqual(normalizePOSWorkMetadata(JSON.parse(JSON.stringify(metadata))), metadata);
  assert.equal(normalizePOSWorkMetadata({}).saveLocationToCustomer, true);
  assert.notDeepEqual(normalizePOSWorkMetadata(metadata), normalizePOSWorkMetadata({ ...metadata, installNotes: 'Cambio' }));
});

test('el POS incluye ficha en órdenes aparcadas, snapshot y firma de recuperación', async () => {
  const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(checkout, /const pendingSaleSignature =[^]*?\.\.\.normalizePOSWorkMetadata\(snapshot\)/);
  assert.match(checkout, /const payload=\{form:\{\.\.\.form\},cart,[^\n]*workOrderShortName,selectedWorkAreas,structureSpecs,installNotes,saveLocationToCustomer,clientBriefHtml/);
  assert.match(checkout, /const recoveredSnapshot=\{[^\n]*\.\.\.normalizePOSWorkMetadata\(payload\)/);
  assert.match(checkout, /setClientBriefHtml\(recoveredSnapshot\.clientBriefHtml\)/);
  assert.match(checkout, /save_location_to_customer:saveLocationToCustomer/);
});