export type Frame = {
  x: number;
  distance: number;
  speed: number;
  sector: number;
  shield: boolean;
  hit: number;
  boost: number;
  magnet: number;
  ghost: number;
  ship: number;
  tick: number;
  objects: {
    id: number;
    lane: number;
    z: number;
    kind: 'gem' | 'wall' | 'shield' | 'magnet' | 'phase' | 'repair';
  }[];
  phase: 'menu' | 'playing' | 'paused' | 'lost' | 'won';
  lives: number;
  score: number;
  gems: number;
  combo: number;
};

type GameEvent = 'gem' | 'hit' | 'shield' | 'boost' | 'lost' | 'won' | 'start';
type Item = Frame['objects'][number];

export function createGame(onEvent: (e: GameEvent) => void): {
  state: Frame;
  start: (seed?: number, ship?: number, sector?: number) => void;
  move: (direction: number) => void;
  pause: () => void;
  step: (dt: number) => void;
} {
  const state: Frame = {
    x: 0,
    distance: 0,
    speed: 18,
    sector: 1,
    shield: false,
    hit: 0,
    boost: 0,
    magnet: 0,
    ghost: 0,
    ship: 0,
    tick: 0,
    objects: [],
    phase: 'menu',
    lives: 3,
    score: 0,
    gems: 0,
    combo: 0,
  };
  let id = 0;
  let nextRow = 0;
  let boostTime = 0;
  let hitTime = 0;
  let rowIndex = 0;
  let lastSafe = 0;
  let rng = 1;
  let accumulator = 0;
  let magnetTime = 0;
  let ghostTime = 0;
  const random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  const randomLane = () => Math.floor(random() * 3) - 1;
  const add = (lane: number, z: number, kind: Item['kind']) =>
    state.objects.push({ id: ++id, lane, z, kind });
  function pickup(): Item['kind'] {
    if (rowIndex > 0 && rowIndex % 19 === 0) return 'repair';
    if (rowIndex > 0 && rowIndex % 17 === 0) return 'phase';
    if (rowIndex > 0 && rowIndex % 13 === 0) return 'magnet';
    if (rowIndex > 0 && rowIndex % 11 === 0) return 'shield';
    return 'gem';
  }
  function fill() {
    while (nextRow <= 140) {
      const lane = randomLane();
      // Later sectors alternate open lanes in widely spaced double-wall gates.
      const advanced = state.distance + nextRow >= 600;
      const level = Math.min(
        9,
        1 + Math.floor((state.distance + nextRow) / 600),
      );
      const gateEvery = level >= 7 ? 3 : level >= 4 ? 4 : 5;
      const gate = advanced && rowIndex % gateEvery === 2;
      if (gate) {
        const direction =
          lastSafe >= 1 ? -1 : lastSafe <= -1 ? 1 : random() < 0.5 ? -1 : 1;
        lastSafe += direction;
        for (let wallLane = -1; wallLane <= 1; wallLane++)
          if (wallLane !== lastSafe) add(wallLane, nextRow, 'wall');
        add(lastSafe, nextRow, 'gem');
      } else if (rowIndex % 3 !== 0) {
        add(lane, nextRow, 'wall');
        const safe = ((lane + 2 + Math.floor(random() * 2)) % 3) - 1;
        add(safe, nextRow, pickup());
      } else {
        add(lane, nextRow, pickup());
      }
      rowIndex++;
      nextRow +=
        (gate || (advanced && rowIndex % gateEvery === 2) ? 40 : 28) +
        random() * 6;
    }
  }
  function reset(seed = 1, ship = 0, sector = 1) {
    rng = Number.isFinite(seed) ? seed >>> 0 : 1;
    const chosenSector = Number.isFinite(sector)
      ? Math.max(1, Math.min(9, Math.floor(sector)))
      : 1;
    const chosenShip = Number.isFinite(ship)
      ? Math.max(0, Math.min(4, Math.floor(ship)))
      : 0;
    Object.assign(state, {
      x: 0,
      distance: (chosenSector - 1) * 600,
      speed: 18,
      sector: chosenSector,
      shield: false,
      hit: 0,
      boost: 0,
      magnet: 0,
      ghost: 0,
      ship: chosenShip,
      tick: 0,
      objects: [],
      phase: 'playing',
      lives: 3,
      score: 0,
      gems: 0,
      combo: 0,
    });
    id = 0;
    nextRow = 45;
    rowIndex = 0;
    lastSafe = 0;
    boostTime = 0;
    hitTime = 0;
    magnetTime = 0;
    ghostTime = 0;
    accumulator = 0;
    fill();
  }
  nextRow = 35;
  fill();
  function advance(dt: number) {
    const playing = state.phase === 'playing';
    const traveled = (playing ? state.speed : 7) * dt;
    if (playing) {
      state.distance = Math.min(5400, state.distance + traveled);
      state.sector = Math.min(9, 1 + Math.floor(state.distance / 600));
      boostTime = Math.max(0, boostTime - dt);
      hitTime = Math.max(0, hitTime - dt);
      magnetTime = Math.max(0, magnetTime - dt);
      ghostTime = Math.max(0, ghostTime - dt);
      state.magnet = Math.min(1, magnetTime / 8);
      state.ghost = Math.min(1, ghostTime / 5);
      state.boost = Math.min(1, boostTime / 4);
      state.hit = Math.min(1, hitTime / 0.8);
      state.speed = Math.min(
        44,
        18 + (state.distance / 5400) * 18 + (boostTime > 0 ? 8 : 0),
      );
    }
    nextRow -= traveled;
    for (const obj of state.objects) {
      const previous = obj.z;
      obj.z -= traveled;
      if (
        !playing ||
        previous <= 0 ||
        obj.z > 0 ||
        (obj.lane !== state.x && !(obj.kind === 'gem' && magnetTime > 0))
      )
        continue;
      if (obj.kind === 'gem') {
        state.gems++;
        state.combo++;
        state.score += 10 * Math.min(10, state.combo);
        onEvent('gem');
        if (state.combo % 5 === 0) {
          boostTime = 4;
          state.boost = 1;
          onEvent('boost');
        }
      } else if (obj.kind === 'shield') {
        state.shield = true;
        onEvent('shield');
      } else if (obj.kind === 'magnet') {
        magnetTime = 8;
        state.magnet = 1;
      } else if (obj.kind === 'phase') {
        ghostTime = 5;
        state.ghost = 1;
      } else if (obj.kind === 'repair') {
        state.lives = Math.min(3, state.lives + 1);
      } else if (ghostTime <= 0) {
        state.combo = 0;
        hitTime = 0.8;
        state.hit = 1;
        if (state.shield) state.shield = false;
        else state.lives--;
        onEvent('hit');
        if (state.lives <= 0) {
          state.lives = 0;
          state.phase = 'lost';
          break;
        }
      }
    }
    state.objects = state.objects.filter((obj) => obj.z > 0);
    fill();
    if (playing && state.phase === 'playing' && state.distance >= 5400) {
      state.phase = 'won';
    }
    if (playing) {
      state.tick++;
      if (state.phase === 'lost') onEvent('lost');
      else if (state.phase === 'won') onEvent('won');
    }
  }
  return {
    state,
    start(seed, ship, sector) {
      reset(seed, ship, sector);
      onEvent('start');
    },
    move(direction) {
      if (
        state.phase === 'playing' &&
        Number.isFinite(direction) &&
        direction !== 0
      )
        state.x = Math.max(-1, Math.min(1, state.x + Math.sign(direction)));
    },
    pause() {
      if (state.phase === 'playing') state.phase = 'paused';
      else if (state.phase === 'paused') state.phase = 'playing';
    },
    step(dt) {
      if (
        !Number.isFinite(dt) ||
        dt <= 0 ||
        (state.phase !== 'playing' && state.phase !== 'menu')
      )
        return;
      accumulator += dt;
      const fixed = 1 / 60;
      while (
        accumulator + 1e-10 >= fixed &&
        (state.phase === 'playing' || state.phase === 'menu')
      ) {
        accumulator -= fixed;
        advance(fixed);
      }
    },
  };
}

/** Replays inputs recorded before the fixed step at the given tick. */
export function replay(seed: number, moves: [number, number][]): Frame {
  const game = createGame(() => {});
  game.start(seed);
  let index = 0;
  while (game.state.phase === 'playing') {
    while (index < moves.length && moves[index][0] <= game.state.tick) {
      if (moves[index][0] === game.state.tick) game.move(moves[index][1]);
      index++;
    }
    game.step(1 / 60);
  }
  return game.state;
}
