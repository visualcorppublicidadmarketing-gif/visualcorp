import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesRate, previewRate, rateTier } from '../src/lib/rateFilter.ts';

test('Filtra por disponibilidad sin excluir los productos que tienen ambas tarifas', () => {
  const catalog = [
    {price: 8}, {price: 10, installPrice: 15}, {price: 11, corporatePrice: 9},
    {price: 20, corporatePrice: 16, installPrice: 25}, {price: 0},
  ];
  const results = filter => catalog.filter(item => matchesRate(item,filter)).map(item => item.price);
  assert.deepEqual(results('all'), [8,10,11,20,0]);
  assert.deepEqual(results('normal'), [8]);
  assert.deepEqual(results('instalacion'), [10,20]);
  assert.deepEqual(results('installationOnly'), [10]);
  assert.deepEqual(results('corporativo'), [11,20]);
  assert.equal(rateTier('installationOnly'), 'instalacion');
  assert.equal(rateTier('normal'), 'pvp');
  assert.equal(rateTier('all'), 'pvp');
  assert.equal(rateTier('corporativo'), 'corporativo');
});
test('Incluye tarifas solo por escala y descarta valores inválidos', () => {
  const item = {price: 10, corporatePrice: '0', installPrice: -1, tiers: [
    {min_qty: 1, corporate_unit_price: '8', install_unit_price: null},
    {min_qty: 5, corporate_unit_price: 6, install_unit_price: NaN},
    {min_qty: 0, corporate_unit_price: 1, install_unit_price: 1},
  ]};
  assert.equal(matchesRate(item,'normal'), false);
  assert.equal(matchesRate(item,'instalacion'), false);
  assert.equal(matchesRate(item,'corporativo'), true);
  assert.deepEqual(previewRate(item,'corporativo'), {amount:6,scaled:true});
  assert.deepEqual(previewRate({...item,corporatePrice:9},'corporativo'), {amount:9,scaled:false});
  assert.equal(matchesRate({price: null, optionPrices:[{price:8}]}, 'normal'), true);
  assert.equal(matchesRate({price: Infinity, installPrice: 'abc'}, 'normal'), false);
});