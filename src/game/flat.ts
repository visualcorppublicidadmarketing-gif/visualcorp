import type { Frame } from './engine';

type Palette = {
  sky: string;
  glow: string;
  sun: string;
  ridge: string;
  ground: string;
  line: string;
  scene:
    | 'city'
    | 'peaks'
    | 'eclipse'
    | 'ice'
    | 'lava'
    | 'forest'
    | 'orbit'
    | 'storm'
    | 'nova';
};

const palettes: Palette[] = [
  {
    sky: '#291447',
    glow: '#e93b9e',
    sun: '#ffab65',
    ridge: '#3a205d',
    ground: '#17102e',
    line: '#f64ebd',
    scene: 'city',
  },
  {
    sky: '#12284d',
    glow: '#278bfa',
    sun: '#72efff',
    ridge: '#173a65',
    ground: '#0b1530',
    line: '#35dcff',
    scene: 'peaks',
  },
  {
    sky: '#28104b',
    glow: '#873cff',
    sun: '#ff579f',
    ridge: '#39205b',
    ground: '#160d2c',
    line: '#bd66ff',
    scene: 'eclipse',
  },
  {
    sky: '#173a51',
    glow: '#59bedc',
    sun: '#d3f9ff',
    ridge: '#35637d',
    ground: '#142c40',
    line: '#84ebff',
    scene: 'ice',
  },
  {
    sky: '#501b24',
    glow: '#ed5927',
    sun: '#ffc05e',
    ridge: '#68262c',
    ground: '#2c151e',
    line: '#ff7839',
    scene: 'lava',
  },
  {
    sky: '#143a37',
    glow: '#36b76a',
    sun: '#d9ff77',
    ridge: '#225c45',
    ground: '#112c29',
    line: '#5affab',
    scene: 'forest',
  },
  {
    sky: '#211747',
    glow: '#596df2',
    sun: '#d0a8ff',
    ridge: '#30265f',
    ground: '#15112f',
    line: '#8b8eff',
    scene: 'orbit',
  },
  {
    sky: '#1c2548',
    glow: '#568bd9',
    sun: '#e0eaff',
    ridge: '#303b65',
    ground: '#121a34',
    line: '#91b8ff',
    scene: 'storm',
  },
  {
    sky: '#481b47',
    glow: '#ff4179',
    sun: '#fff2aa',
    ridge: '#5c2858',
    ground: '#28142e',
    line: '#ff8a9a',
    scene: 'nova',
  },
];

function polygon(
  g: CanvasRenderingContext2D,
  points: number[],
  fill: string,
  stroke?: string,
  width = 1,
) {
  g.beginPath();
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// The scenery is cached at the current size and rebuilt only when the sector changes.
function backdrop(w: number, h: number, ratio: number, p: Palette) {
  const canvas = surface(Math.ceil(w * ratio), Math.ceil(h * ratio));
  const g = canvas.getContext('2d')!;
  g.scale(ratio, ratio);
  const rnd = random(2818 + palettes.indexOf(p) * 31);
  const horizon = h * 0.39;
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#07091e');
  sky.addColorStop(0.56, p.sky);
  sky.addColorStop(1, p.glow);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const sx = w * 0.5;
  const sy = horizon * 0.79;
  const sr = Math.min(w * 0.16, h * 0.135);
  const halo = g.createRadialGradient(sx, sy, sr * 0.55, sx, sy, sr * 3.1);
  halo.addColorStop(0, p.glow + 'b0');
  halo.addColorStop(0.5, p.glow + '31');
  halo.addColorStop(1, p.glow + '00');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, horizon);
  for (let i = 0; i < 105; i++) {
    const x = rnd() * w;
    const y = rnd() * horizon * 0.88;
    const size = 0.45 + rnd() * 1.15;
    g.fillStyle = i % 7 === 0 ? p.sun : '#d6e6ff9a';
    g.fillRect(x, y, size, size);
  }
  if (p.scene === 'nova') {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const b = a + 0.025;
      const len = sr * (1.8 + rnd() * 1.4);
      polygon(
        g,
        [
          sx + Math.cos(a) * sr,
          sy + Math.sin(a) * sr,
          sx + Math.cos(b) * len,
          sy + Math.sin(b) * len,
          sx + Math.cos(b + 0.012) * sr,
          sy + Math.sin(b + 0.012) * sr,
        ],
        p.sun + '42',
      );
    }
  }
  g.save();
  g.beginPath();
  g.arc(sx, sy, sr, 0, Math.PI * 2);
  g.clip();
  const sun = g.createLinearGradient(0, sy - sr, 0, sy + sr);
  sun.addColorStop(0, p.sun);
  sun.addColorStop(1, p.glow);
  g.fillStyle = sun;
  g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  if (p.scene === 'eclipse') {
    g.fillStyle = '#100c2b';
    g.beginPath();
    g.arc(sx + sr * 0.21, sy - sr * 0.13, sr * 0.92, 0, Math.PI * 2);
    g.fill();
  } else {
    for (let i = 0; i < 5; i++) {
      g.fillStyle = p.sky;
      g.fillRect(
        sx - sr,
        sy + sr * (0.12 + i * 0.19),
        sr * 2,
        Math.max(1, sr * 0.025 * i),
      );
    }
  }
  g.restore();
  if (p.scene === 'orbit') {
    g.save();
    g.translate(sx, sy);
    g.rotate(-0.24);
    g.strokeStyle = p.sun + 'c0';
    g.lineWidth = Math.max(1.5, sr * 0.045);
    g.beginPath();
    g.ellipse(0, 0, sr * 1.75, sr * 0.29, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  // Layered ridgelines leave the horizon open behind the track.
  for (let layer = 0; layer < 3; layer++) {
    const base = horizon * (0.78 + layer * 0.11);
    const points = [0, horizon + 2, 0, base];
    const steps = 48;
    for (let i = 1; i <= steps; i++) {
      const x = (w * i) / steps;
      const wave =
        Math.sin(i * (0.51 + layer * 0.09) + layer * 2.3) * 0.48 +
        Math.sin(i * 0.91 + layer) * 0.24 +
        rnd() * 0.25;
      points.push(x, base - wave * horizon * (0.21 - layer * 0.045));
    }
    points.push(w, horizon + 2);
    polygon(
      g,
      points,
      layer === 0 ? p.ridge : layer === 1 ? p.sky : p.ground,
      layer === 0 ? p.glow + '80' : undefined,
      1,
    );
  }
  if (p.scene === 'city' || p.scene === 'orbit') {
    for (let i = 0; i < 40; i++) {
      const x = (w * i) / 40 + rnd() * w * 0.009;
      const bw = w * (0.012 + rnd() * 0.018);
      const bh = horizon * (0.08 + rnd() * 0.34);
      const y = horizon - bh;
      g.fillStyle = p.ground;
      g.fillRect(x, y, bw, bh);
      g.fillStyle = p.line + 'bb';
      g.fillRect(x, y, Math.max(1, bw * 0.08), bh);
      for (let j = 1; j < 4; j++) {
        g.fillStyle = p.sun + '72';
        g.fillRect(x + bw * 0.34, y + (bh * j) / 5, bw * 0.44, 1);
      }
    }
  } else if (p.scene === 'forest') {
    for (let i = 0; i < 58; i++) {
      const x = (w * i) / 58;
      const th = horizon * (0.08 + rnd() * 0.25);
      polygon(
        g,
        [x, horizon - th, x + th * 0.24, horizon, x - th * 0.24, horizon],
        p.ground,
        p.line + '68',
      );
    }
  } else if (p.scene === 'ice' || p.scene === 'lava') {
    for (let i = 0; i < 22; i++) {
      const x = rnd() * w;
      const th = horizon * (0.04 + rnd() * 0.2);
      polygon(
        g,
        [x, horizon - th, x + th * 0.24, horizon, x - th * 0.17, horizon],
        p.ridge,
        p.line + '75',
      );
    }
  } else if (p.scene === 'storm') {
    for (const f of [0.14, 0.79, 0.93]) {
      const x = w * f;
      g.strokeStyle = p.sun;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, horizon * 0.29);
      g.lineTo(x - 6, horizon * 0.48);
      g.lineTo(x + 3, horizon * 0.47);
      g.lineTo(x - 8, horizon * 0.73);
      g.stroke();
    }
  }
  const floor = g.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, p.ridge);
  floor.addColorStop(0.24, p.ground);
  floor.addColorStop(1, '#090c20');
  g.fillStyle = floor;
  g.fillRect(0, horizon, w, h - horizon);
  const a = w * 0.5,
    b = horizon,
    u = Math.min(w * 0.26, h * 0.28);
  // Track edges and lane guides converge at the horizon.
  const endK = (h - b) / (h * 0.39);
  const edge = u * 1.5;
  const road = g.createLinearGradient(0, b, 0, h);
  road.addColorStop(0, p.ridge);
  road.addColorStop(0.3, p.ground);
  road.addColorStop(1, '#11112a');
  g.beginPath();
  g.moveTo(a - 1, b);
  g.lineTo(a - edge * endK, h);
  g.lineTo(a + edge * endK, h);
  g.lineTo(a + 1, b);
  g.closePath();
  g.fillStyle = road;
  g.fill();
  for (const side of [-1, 1]) {
    for (const layer of [0, 1]) {
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(a + side * edge * endK, h);
      g.strokeStyle = layer ? p.line : p.line + '44';
      g.lineWidth = layer ? 1.6 : 7;
      g.stroke();
    }
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(a + side * u * 0.5 * endK, h);
    g.strokeStyle = '#9fb8ed48';
    g.lineWidth = 1;
    g.stroke();
  }
  return canvas;
}

type ShipArt = {
  base: string;
  light: string;
  dark: string;
  flame: string;
  outline: number[];
  inset: number[];
  wing: number[];
};

const shipArt: ShipArt[] = [
  {
    base: '#b8d6ec',
    light: '#f3fbff',
    dark: '#415d83',
    flame: '#53edff',
    outline: [
      80, 15, 102, 63, 132, 99, 105, 95, 93, 110, 67, 110, 55, 95, 28, 99, 58,
      63,
    ],
    inset: [80, 28, 94, 72, 87, 89, 73, 89, 66, 72],
    wing: [57, 69, 65, 87, 43, 92],
  },
  {
    base: '#fa7933',
    light: '#ffcd71',
    dark: '#963715',
    flame: '#ff9742',
    outline: [
      80, 12, 96, 53, 125, 85, 128, 105, 99, 92, 92, 111, 68, 111, 61, 92, 32,
      105, 35, 85, 64, 53,
    ],
    inset: [80, 25, 91, 64, 87, 88, 73, 88, 69, 64],
    wing: [48, 73, 65, 79, 61, 92],
  },
  {
    base: '#23cdbd',
    light: '#a2fff2',
    dark: '#116e79',
    flame: '#55ffe0',
    outline: [
      80, 25, 105, 61, 143, 79, 132, 99, 103, 92, 92, 108, 68, 108, 57, 92, 28,
      99, 17, 79, 55, 61,
    ],
    inset: [80, 35, 95, 66, 87, 86, 73, 86, 65, 66],
    wing: [28, 81, 58, 69, 57, 85],
  },
  {
    base: '#a56df0',
    light: '#e6c8ff',
    dark: '#58358a',
    flame: '#d47cff',
    outline: [
      80, 14, 98, 56, 114, 69, 133, 63, 119, 91, 101, 100, 91, 112, 69, 112, 59,
      100, 41, 91, 27, 63, 46, 69, 62, 56,
    ],
    inset: [80, 26, 93, 67, 88, 90, 72, 90, 67, 67],
    wing: [36, 70, 52, 74, 61, 91, 47, 86],
  },
  {
    base: '#e9aa32',
    light: '#fff0a3',
    dark: '#a35b20',
    flame: '#ffd75a',
    outline: [
      80, 10, 98, 57, 116, 73, 139, 68, 126, 94, 103, 96, 91, 112, 69, 112, 57,
      96, 34, 94, 21, 68, 44, 73, 62, 57,
    ],
    inset: [80, 23, 94, 66, 87, 91, 73, 91, 66, 66],
    wing: [29, 74, 55, 79, 61, 91, 40, 87],
  },
];

function shipSprite(art: ShipArt, index: number) {
  const canvas = surface(320, 320);
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  const glow = g.createRadialGradient(80, 117, 2, 80, 117, 37);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.17, art.flame + 'de');
  glow.addColorStop(0.55, art.flame + '56');
  glow.addColorStop(1, art.flame + '00');
  g.fillStyle = glow;
  g.fillRect(40, 80, 80, 80);
  polygon(g, [68, 101, 80, 151, 92, 101], art.flame);
  polygon(g, [74, 104, 80, 137, 86, 104], '#f0ffff');
  if (index === 1 || index === 4) {
    polygon(g, [58, 96, 64, 133, 72, 101], art.flame);
    polygon(g, [88, 101, 96, 133, 102, 96], art.flame);
  }
  const metal = g.createLinearGradient(25, 26, 126, 110);
  metal.addColorStop(0, art.light);
  metal.addColorStop(0.48, art.base);
  metal.addColorStop(1, art.dark);
  g.beginPath();
  g.moveTo(art.outline[0], art.outline[1]);
  for (let i = 2; i < art.outline.length; i += 2)
    g.lineTo(art.outline[i], art.outline[i + 1]);
  g.closePath();
  g.fillStyle = metal;
  g.fill();
  g.strokeStyle = art.light;
  g.lineWidth = 1.8;
  g.stroke();
  polygon(g, art.wing, art.dark, art.light, 1);
  const mirrored = art.wing.slice();
  for (let i = 0; i < mirrored.length; i += 2) mirrored[i] = 160 - mirrored[i];
  polygon(g, mirrored, art.dark, art.light, 1);
  polygon(g, art.inset, '#153054', art.light, 1.2);
  polygon(g, [80, 36, 87, 64, 80, 77, 74, 63], '#78d9f8');
  g.fillStyle = art.flame;
  g.fillRect(76, 93, 8, 10);
  return canvas;
}

function itemSprite(
  kind: 'wall' | 'gem' | 'shield' | 'magnet' | 'phase' | 'repair',
) {
  const canvas = surface(256, 256);
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  if (kind === 'wall') {
    polygon(g, [18, 34, 31, 20, 115, 20, 104, 34], '#ff9297', '#ffd2c4', 1.5);
    polygon(
      g,
      [104, 34, 115, 20, 115, 96, 104, 111],
      '#9e1639',
      '#ff7585',
      1.5,
    );
    polygon(g, [18, 34, 104, 34, 104, 111, 18, 111], '#d82c4b', '#ff8997', 2);
    g.fillStyle = '#ffb6a3';
    g.fillRect(19, 39, 84, 4);
    g.fillRect(19, 102, 84, 4);
    g.strokeStyle = '#ffded2';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(40, 51);
    g.lineTo(82, 94);
    g.moveTo(82, 51);
    g.lineTo(40, 94);
    g.stroke();
    return canvas;
  }
  const colors = {
    gem: '#45f4d6',
    shield: '#60a9ff',
    magnet: '#ff83c4',
    phase: '#be88ff',
    repair: '#8cff8d',
  };
  const color = colors[kind];
  const glow = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  glow.addColorStop(0, color + '90');
  glow.addColorStop(0.55, color + '35');
  glow.addColorStop(1, color + '00');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  if (kind === 'gem') {
    polygon(g, [64, 15, 91, 58, 64, 110, 37, 58], color, '#dafff9', 2);
    polygon(g, [64, 15, 64, 110, 47, 58], '#16a78f');
    polygon(g, [64, 15, 77, 58, 64, 110], '#a8fff2');
    return canvas;
  }
  g.fillStyle = '#172440';
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.beginPath();
  if (kind === 'phase') {
    g.moveTo(64, 18);
    g.lineTo(103, 40);
    g.lineTo(103, 87);
    g.lineTo(64, 109);
    g.lineTo(25, 87);
    g.lineTo(25, 40);
    g.closePath();
  } else {
    g.arc(64, 64, 40, 0, Math.PI * 2);
  }
  g.fill();
  g.stroke();
  g.strokeStyle = '#f1faff';
  g.fillStyle = '#f1faff';
  g.lineWidth = 6;
  if (kind === 'shield') {
    polygon(
      g,
      [64, 33, 86, 43, 82, 68, 64, 91, 46, 68, 42, 43],
      color,
      '#e2f5ff',
      2,
    );
  } else if (kind === 'magnet') {
    g.beginPath();
    g.moveTo(46, 40);
    g.lineTo(46, 65);
    g.arc(64, 65, 18, Math.PI, 0, true);
    g.lineTo(82, 40);
    g.stroke();
    g.fillStyle = color;
    g.fillRect(41, 38, 10, 11);
    g.fillRect(77, 38, 10, 11);
  } else if (kind === 'phase') {
    polygon(
      g,
      [69, 30, 46, 67, 62, 67, 57, 96, 85, 55, 67, 55],
      color,
      '#f5eaff',
      2,
    );
  } else {
    g.fillRect(58, 36, 12, 56);
    g.fillRect(36, 58, 56, 12);
  }
  return canvas;
}

export function flatScene(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const ships = shipArt.map(shipSprite);
  const items = {
    wall: itemSprite('wall'),
    gem: itemSprite('gem'),
    shield: itemSprite('shield'),
    magnet: itemSprite('magnet'),
    phase: itemSprite('phase'),
    repair: itemSprite('repair'),
  };
  let cached: HTMLCanvasElement | undefined;
  let lastW = 0,
    lastH = 0,
    lastRatio = 0,
    lastSector = 0;
  let lastTime = 0,
    shipX = 0,
    lastDistance = 0;
  const rnd = random(6831);
  const streaks = Array.from({ length: 36 }, () => ({
    side: rnd() < 0.5 ? -1 : 1,
    offset: 1.7 + rnd() * 3.8,
    z: rnd() * 120,
    length: 0.6 + rnd() * 2.5,
  }));

  function render(s: Frame, time: number) {
    const w = c.clientWidth,
      h = c.clientHeight;
    if (w < 1 || h < 1) return;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      Math.sqrt(2500000 / (w * h)),
    );
    const sector = Math.max(
      1,
      Math.min(palettes.length, Math.floor(s.sector) || 1),
    );
    const p = palettes[sector - 1];
    if (w !== lastW || h !== lastH || ratio !== lastRatio) {
      c.width = Math.round(w * ratio);
      c.height = Math.round(h * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      lastW = w;
      lastH = h;
      lastRatio = ratio;
      cached = undefined;
    }
    if (!cached || sector !== lastSector) {
      cached = backdrop(w, h, ratio, p);
      lastSector = sector;
    }
    g.drawImage(cached, 0, 0, w, h);
    const a = w * 0.5,
      b = h * 0.39;
    const u = Math.min(w * 0.26, h * 0.28);
    const dt = Math.min(0.05, Math.max(0, time - lastTime));
    lastTime = time;
    if (s.distance + 1 < lastDistance) shipX = s.x * u;
    lastDistance = s.distance;
    shipX += (s.x * u - shipX) * (1 - Math.exp(-dt * 18));
    const travel = s.distance + (s.phase === 'menu' ? time * 7 : 0);
    const edge = u * 1.5;
    // Project equally spaced world rows onto the track.
    const shift = (travel * 0.42) % 1;
    for (let j = 0; j < 24; j++) {
      const z = (j + 1 - shift) * 3;
      const k = 12 / (12 + z);
      const y = b + h * 0.39 * k;
      const half = edge * k;
      g.fillStyle = p.line + (k > 0.45 ? '55' : '2a');
      g.fillRect(a - half, y, half * 2, Math.max(0.6, k * 1.5));
    }
    // Moving roadside markers and sparse speed streaks.
    for (let j = 0; j < 13; j++) {
      const z = (j * 6 + 78 - ((travel * 0.8) % 6)) % 78;
      const k = 12 / (12 + z);
      const y = b + h * 0.39 * k;
      for (const side of [-1, 1]) {
        const x = a + side * edge * 1.09 * k;
        g.fillStyle = p.line + 'bb';
        g.fillRect(x - k, y - k * 8, k * 2, k * 8);
      }
    }
    // A single path batches the roadside motion lines.
    g.beginPath();
    const streakShift = (travel * 1.5) % 120;
    for (const streak of streaks) {
      const z = (streak.z + 120 - streakShift) % 120;
      const k = 12 / (12 + z);
      const far = 12 / (12 + z + streak.length * (1 + s.boost * 2));
      const side = streak.side * edge * streak.offset;
      g.moveTo(a + side * k, b + h * 0.39 * k);
      g.lineTo(a + side * far, b + h * 0.39 * far);
    }
    g.strokeStyle = p.line + '48';
    g.lineWidth = 1;
    g.stroke();
    for (let i = s.objects.length - 1; i >= 0; i--) {
      const obj = s.objects[i];
      if (obj.z > 150 || obj.z < 0) continue;
      const k = 12 / (12 + obj.z);
      const x = a + obj.lane * u * k;
      const y = b + h * 0.39 * k;
      const r = u * 0.35 * k;
      const icon = items[obj.kind];
      if (!icon) continue;
      const size = r * (obj.kind === 'wall' ? 2.65 : 2.9);
      const bob =
        obj.kind === 'wall' ? 0 : Math.sin(time * 3 + obj.id) * r * 0.09;
      g.drawImage(icon, x - size / 2, y - size * 0.9 + bob, size, size);
    }
    const x = a + shipX;
    const y = h * 0.78 + Math.sin(time * 3.2) * u * 0.012;
    const r = u * 0.48;
    g.save();
    g.translate(x, y);
    g.rotate(
      Math.max(
        -0.26,
        Math.min(0.26, ((s.x * u - shipX) / Math.max(u, 1)) * -0.3),
      ),
    );
    if (s.ghost > 0) g.globalAlpha = 0.62 + Math.sin(time * 16) * 0.12;
    const size = r * (3.1 + s.boost * 0.12);
    g.drawImage(ships[s.ship] || ships[0], -size / 2, -size * 0.48, size, size);
    g.restore();
    if (s.shield || s.magnet > 0 || s.ghost > 0) {
      g.save();
      g.lineWidth = 1.6;
      g.strokeStyle = s.shield
        ? '#74dcff'
        : s.magnet > 0
          ? '#ff83c4'
          : '#be88ff';
      g.setLineDash(s.shield ? [] : [5, 4]);
      g.beginPath();
      g.ellipse(x, y + r * 0.03, r * 1.03, r * 1.08, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    if (s.hit > 0) {
      g.fillStyle = 'rgba(255,40,66,' + Math.min(0.25, s.hit * 0.25) + ')';
      g.fillRect(0, 0, w, h);
    }
  }

  return {
    render,
    dispose() {
      cached = undefined;
    },
  };
}
