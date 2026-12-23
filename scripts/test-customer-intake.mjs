import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerRegistrationUrl,
  buildCustomerShareWhatsAppUrl,
  parseCustomerWhatsAppSnippet,
} from '../src/lib/customerIntake.ts';

test('buildCustomerRegistrationUrl handles brand and advisor params cleanly', () => {
  assert.equal(
    buildCustomerRegistrationUrl({ origin: 'https://visualcorp-suite.vercel.app/' }),
    'https://visualcorp-suite.vercel.app/registro-cliente',
  );
  const gp = buildCustomerRegistrationUrl({
    origin: 'https://visualcorp-suite.vercel.app',
    brand: 'gigaprint',
    advisor: 'Ana Pérez',
  });
  assert.ok(gp.startsWith('https://visualcorp-suite.vercel.app/registro-cliente?'));
  assert.ok(gp.includes('marca=gigaprint'));
  assert.ok(gp.includes('asesora=Ana+P%C3%A9rez'));
});

test('buildCustomerShareWhatsAppUrl produces valid WhatsApp links with and without recipient', () => {
  const url = 'https://visualcorp-suite.vercel.app/registro-cliente?marca=gigaprint';
  const generic = buildCustomerShareWhatsAppUrl({ registrationUrl: url, brand: 'gigaprint', advisor: 'Ana' });
  assert.ok(generic.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(generic).includes('Gigaprint'));
  assert.ok(decodeURIComponent(generic).includes(url));

  const targeted = buildCustomerShareWhatsAppUrl({
    registrationUrl: url,
    brand: 'visualcorp',
    recipientPhone: '099 123 4567',
  });
  assert.ok(targeted.startsWith('https://wa.me/593991234567?text='));
});

test('parseCustomerWhatsAppSnippet extracts billing, contact, address, and Maps pin cleanly', () => {
  const raw = `
    Nombre: María Gómez S.A.S.
    RUC: 0993383283001
    Tel: 099-123-4567
    Correo: Facturacion@Empresa.com
    Empresa: Comercial Sol
    Ciudad: Milagro
    Dirección: Av. García Moreno y 9 de Octubre https://maps.app.goo.gl/abc123
  `;
  const parsed = parseCustomerWhatsAppSnippet(raw);
  assert.equal(parsed.name, 'María Gómez S.A.S.');
  assert.equal(parsed.documentReference, '0993383283001');
  assert.equal(parsed.phone, '0991234567');
  assert.equal(parsed.email, 'facturacion@empresa.com');
  assert.equal(parsed.company, 'Comercial Sol');
  assert.equal(parsed.city, 'Milagro');
  assert.equal(parsed.address, 'Av. García Moreno y 9 de Octubre');
  assert.equal(parsed.mapsUrl, 'https://maps.app.goo.gl/abc123');
});

test('parseCustomerWhatsAppSnippet avoids inventing missing fields', () => {
  const parsed = parseCustomerWhatsAppSnippet('Solo hola buen día 0987654321');
  assert.equal(parsed.phone, '0987654321');
  assert.equal(parsed.name, undefined);
  assert.equal(parsed.documentReference, undefined);
  assert.equal(parsed.email, undefined);
  assert.equal(parsed.mapsUrl, undefined);
});
