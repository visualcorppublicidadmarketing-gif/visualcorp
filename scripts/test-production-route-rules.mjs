import assert from 'node:assert/strict';
import { recommendProductionRoute } from '../src/lib/productionRouteRules.ts';

const cases = [
  ['Creación de logos', 'Diseño de identidad', 'design_only'],
  ['Camiseta de algodón DTF A3', 'Ropa y Textiles', 'dtf_textile'],
  ['Jarro sublimado mágico', 'Souvenirs', 'sublimation'],
  ['Cintra PVC 3 mm + vinil laminado', 'Sustratos rígidos', 'rigid_vinyl'],
  ['Calendario de escritorio · doble anillo', 'Imprenta', 'print_bind'],
  ['Tarjeta de presentación · couché', 'Imprenta', 'printing_press'],
  ['Vinil para piso impreso', 'Impresiones', 'print'],
  ['Lápida de acrílico + foto en relieve', 'Sustratos rígidos', 'custom_acrylic_memento'],
  ['Portacredencial estándar para brazo', 'Credenciales PVC', 'none'],
  ['Jarro Mason transparente', 'Souvenirs', null],
  ['Camiseta de campaña', 'Campana Camisetas', null],
  ['Bolígrafo con DTF full color', 'Souvenirs', null],
  ['Polo bordado', 'Ropa y Textiles', null],
  ['Foamboard PVC 5 mm', 'Sustratos rígidos', null],
];
for (const [name, family, expected] of cases) {
  assert.equal(recommendProductionRoute({ id: name, name, family })?.workflow_code ?? null, expected, name);
}
assert.equal(recommendProductionRoute({ id: '1', name: 'Camiseta DTF' }, new Set(['sublimation'])), null);
console.log(`${cases.length + 1} reglas verificadas`);
