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
  ['Polo bordado', 'Ropa y Textiles', 'embroidered_textile'],
  ['Corpóreos publicitarios', 'Rótulos', 'cnc_display', 'Impresión a color y corte CNC'],
  ['Jarro metalizado para vinil troquelado', 'Souvenirs', 'cut_vinyl_apply', 'Aplicar diseño en vinil'],
  ['Letreros luminosos · caja de luz LED', 'Rótulos', 'lightbox_graphic', 'Impresión translúcida con LED'],
  ['Corpóreos publicitarios', 'Rótulos', null],
  ['Gorra de gabardina con bordado frontal', 'Textiles', 'embroidered_textile'],
  ['Credencial de PVC · 1 cara', 'Credenciales', 'pvc_credential'],
  ['Etiquetas en vinil + laminación — plancha', 'Vinil', 'laminated_labels', 'Impresión, laminado y troquelado'],
  ['Etiquetas en vinil — media plancha', 'Vinil', 'troquelado', 'Impresión y troquelado'],
  ['Etiquetas en vinil sin corte', 'Vinil', null],
  ['Roll up 80 × 200 + lona premium', 'Displays', 'display_graphic'],
  ['Portabanner en A de doble cara', 'Displays', 'display_graphic', 'Incluye lona'],
  ['Portacredencial con cordón', 'Credenciales', null],
  ['Bolígrafo con DTF full color', 'Souvenirs', null],
  ['Foamboard PVC 5 mm', 'Sustratos rígidos', null],
];
for (const [name, family, expected, description] of cases) {
  assert.equal(recommendProductionRoute({ id: name, name, family, description })?.workflow_code ?? null, expected, name);
}
assert.equal(recommendProductionRoute({ id: '1', name: 'Camiseta DTF' }, new Set(['sublimation'])), null);
console.log(`${cases.length + 1} reglas verificadas`);
