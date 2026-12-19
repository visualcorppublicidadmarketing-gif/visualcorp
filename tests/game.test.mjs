import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, replay } from '../src/game/engine.ts';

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
  assert.equal(maxSector, 9);
  assert.equal(state.distance, 5400);
  assert.equal(state.phase, 'won');
  assert.equal(events.filter((e) => e === 'won').length, 1);
  assert.ok(state.speed <= 44);
});

test('seeded replay matches fixed ticks regardless of frame batching', () => {
  const moves = [
    [0, 1],
    [120, -1],
    [240, -1],
    [360, 1],
    [600, 1],
  ];
  const game = createGame(() => {});
  game.start(0xfedcba98);
  let index = 0;
  while (game.state.phase === 'playing') {
    while (index < moves.length && moves[index][0] === game.state.tick) {
      game.move(moves[index++][1]);
    }
    game.step(1 / 60);
  }
  assert.deepEqual(replay(0xfedcba98, moves), game.state);
  const a = createGame(() => {}),
    b = createGame(() => {});
  a.start(42);
  b.start(42);
  a.step(1);
  for (let i = 0; i < 60; i++) b.step(1 / 60);
  assert.deepEqual(a.state, b.state);
});

test('new pickups attract gems, pass walls and repair lives', () => {
  const game = createGame(() => {});
  game.start(7, 4, 5);
  assert.equal(game.state.ship, 4);
  assert.equal(game.state.sector, 5);
  const collect = (kind, lane = 0) => {
    game.state.objects = [{ id: 1, lane, z: 0.1, kind }];
    game.step(1 / 60);
  };
  collect('magnet');
  assert.ok(game.state.magnet > 0);
  collect('gem', 1);
  assert.equal(game.state.gems, 1);
  collect('wall');
  assert.equal(game.state.lives, 2);
  collect('repair');
  assert.equal(game.state.lives, 3);
  collect('phase');
  assert.ok(game.state.ghost > 0);
  collect('wall');
  assert.equal(game.state.lives, 3);
});

test('terminal event sees the final tick', () => {
  let seen = -1;
  const game = createGame((e) => {
    if (e === 'lost') seen = game.state.tick;
  });
  game.start(1);
  game.state.lives = 1;
  game.state.objects = [{ id: 1, lane: 0, z: 0.1, kind: 'wall' }];
  game.step(1 / 60);
  assert.equal(seen, 1);
});
