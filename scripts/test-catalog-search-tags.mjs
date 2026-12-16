import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankPOSProducts } from '../src/lib/posProductSearch.ts';
test('encuentra camisetas por etiquetas y conserva el orden de SKU',()=>{
  const product={id:'dtf-a3',name:'Camiseta DTF A3 full color',sku:'SV083',customOptions:{search_tags:['camisa','cuello V','cuello redondo']}};
  assert.deepEqual(rankPOSProducts([product],'camisa cuello v',{}).map(x=>x.sku),['SV083']);
  assert.deepEqual(rankPOSProducts([product],'SV083',{}).map(x=>x.id),['dtf-a3']);
  assert.deepEqual(rankPOSProducts([product],'sublimación',{}),[]);
});
