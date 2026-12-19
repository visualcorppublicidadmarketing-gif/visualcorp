export type Frame = {
  x: number;
  distance: number;
  speed: number;
  sector: number;
  shield: boolean;
  hit: number;
  boost: number;
  objects: {
    id: number;
    lane: number;
    z: number;
    kind: 'gem' | 'wall' | 'shield';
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
  start: () => void;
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
  const randomLane = () => Math.floor(Math.random() * 3) - 1;
  const add = (lane: number, z: number, kind: Item['kind']) =>
    state.objects.push({ id: ++id, lane, z, kind });
  function fill() {
    while (nextRow <= 140) {
      const lane = randomLane();
      // Later sectors alternate open lanes in widely spaced double-wall gates.
      const advanced = state.distance + nextRow >= 800;
      const gate = advanced && rowIndex % 5 === 2;
      if (gate) {
        const direction =
          lastSafe >= 1
            ? -1
            : lastSafe <= -1
              ? 1
              : Math.random() < 0.5
                ? -1
                : 1;
        lastSafe += direction;
        for (let wallLane = -1; wallLane <= 1; wallLane++)
          if (wallLane !== lastSafe) add(wallLane, nextRow, 'wall');
        add(lastSafe, nextRow, 'gem');
      } else if (rowIndex % 3 !== 0) {
        add(lane, nextRow, 'wall');
        const safe = ((lane + 2 + Math.floor(Math.random() * 2)) % 3) - 1;
        add(safe, nextRow, rowIndex % 11 === 0 ? 'shield' : 'gem');
      } else {
        add(
          lane,
          nextRow,
          rowIndex % 10 === 0 && rowIndex > 0 ? 'shield' : 'gem',
        );
      }
      rowIndex++;
      nextRow +=
        (gate || (advanced && rowIndex % 5 === 2) ? 40 : 28) +
        Math.random() * 6;
    }
  }
  function reset() {
    Object.assign(state, {
      x: 0,
      distance: 0,
      speed: 18,
      sector: 1,
      shield: false,
      hit: 0,
      boost: 0,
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
    fill();
  }
  nextRow = 35;
  fill();
  function advance(dt: number) {
    const playing = state.phase === 'playing';
    const traveled = (playing ? state.speed : 7) * dt;
    if (playing) {
      state.distance = Math.min(2400, state.distance + traveled);
      state.sector = Math.min(3, 1 + Math.floor(state.distance / 800));
      boostTime = Math.max(0, boostTime - dt);
      hitTime = Math.max(0, hitTime - dt);
      state.boost = Math.min(1, boostTime / 4);
      state.hit = Math.min(1, hitTime / 0.8);
      state.speed = Math.min(
        44,
        18 + (state.distance / 2400) * 18 + (boostTime > 0 ? 8 : 0),
      );
    }
    nextRow -= traveled;
    for (const obj of state.objects) {
      const previous = obj.z;
      obj.z -= traveled;
      if (!playing || previous <= 0 || obj.z > 0 || obj.lane !== state.x)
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
      } else {
        state.combo = 0;
        hitTime = 0.8;
        state.hit = 1;
        if (state.shield) state.shield = false;
        else state.lives--;
        onEvent('hit');
        if (state.lives <= 0) {
          state.lives = 0;
          state.phase = 'lost';
          onEvent('lost');
          break;
        }
      }
    }
    state.objects = state.objects.filter((obj) => obj.z > 0);
    fill();
    if (playing && state.phase === 'playing' && state.distance >= 2400) {
      state.phase = 'won';
      onEvent('won');
    }
  }
  return {
    state,
    start() {
      reset();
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
      // Bound each physics step so collisions cannot be skipped on a long frame.
      let remaining = dt;
      while (
        remaining > 0 &&
        (state.phase === 'playing' || state.phase === 'menu')
      ) {
        const slice = Math.min(remaining, 0.05);
        advance(slice);
        remaining -= slice;
      }
    },
  };
}
