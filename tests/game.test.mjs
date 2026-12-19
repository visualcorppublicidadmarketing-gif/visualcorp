import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game/engine.ts';

test('menu animates, start resets, movement and pause respect phase', () => {
  const events = [];
  const game = createGame((e) => events.push(e));
  assert.ok(game.state.objects.length);
  const z = game.state.objects[0].z;
  game.step(0.5);
  assert.ok(game.state.objects[0].z < z);
  assert.equal(game.state.distance, 0);
  game.start();
  assert.equal(game.state.phase, 'playing');
  assert.deepEqual(events, ['start']);
  game.move(-5);
  game.move(-1);
  assert.equal(game.state.x, -1);
  game.pause();
  const distance = game.state.distance;
  game.step(2);
  assert.equal(game.state.distance, distance);
  game.pause();
  game.step(1);
  assert.ok(game.state.distance > distance);
});

test('collection, combo boost, shield and defeat emit events once', () => {
  const events = [];
  const { state, start, step } = createGame((e) => events.push(e));
  start();
  for (let i = 0; i < 5; i++) {
    state.objects = [{ id: i, lane: 0, z: 1, kind: 'gem' }];
    step(0.1);
  }
  assert.equal(state.gems, 5);
  assert.equal(state.combo, 5);
  assert.equal(events.filter((e) => e === 'boost').length, 1);
  assert.ok(state.boost > 0);
  state.objects = [{ id: 9, lane: 0, z: 1, kind: 'shield' }];
  step(0.1);
  assert.equal(state.shield, true);
  state.objects = [{ id: 10, lane: 0, z: 1, kind: 'wall' }];
  step(0.1);
  assert.equal(state.lives, 3);
  assert.equal(state.shield, false);
  assert.equal(state.combo, 0);
  for (let i = 0; i < 3; i++) {
    state.objects = [{ id: i, lane: 0, z: 1, kind: 'wall' }];
    step(0.1);
  }
  assert.equal(state.phase, 'lost');
  assert.equal(state.lives, 0);
  step(5);
  assert.equal(events.filter((e) => e === 'lost').length, 1);
});

test('generated rows remain navigable and game can reach all sectors and victory', () => {
  const events = [];
  const { state, start, step } = createGame((e) => events.push(e));
  start();
  let maxSector = 1;
  let sawGate = false;
  for (let i = 0; i < 3000 && state.phase === 'playing'; i++) {
    for (const obj of state.objects.filter((o) => o.kind === 'wall')) {
      const sameRow = state.objects.filter(
        (o) => Math.abs(o.z - obj.z) < 0.001,
      );
      const walls = sameRow.filter((o) => o.kind === 'wall');
      assert.ok(walls.length <= 2);
      if (walls.length === 2) sawGate = true;
      assert.ok(
        sameRow
          .filter((o) => o.kind !== 'wall')
          .every((o) => walls.every((w) => w.lane !== o.lane)),
      );
    }
    // Remove walls to isolate progress and finish conditions.
    state.objects = state.objects.filter((o) => o.kind !== 'wall');
    step(0.1);
    maxSector = Math.max(maxSector, state.sector);
  }
  assert.ok(sawGate);
  assert.equal(maxSector, 3);
  assert.equal(state.distance, 2400);
  assert.equal(state.phase, 'won');
  assert.equal(events.filter((e) => e === 'won').length, 1);
  assert.ok(state.speed <= 44);
});
