import type { Frame } from './engine';
export function flatScene(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  return {
    dispose() {},
    render(s: Frame, t: number) {
      const w = c.clientWidth,
        h = c.clientHeight,
        a = w / 2,
        b = h * 0.38,
        u = Math.min(w * 0.26, h * 0.28);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const color = ['#ff329e', '#39ddff', '#bc57ff'][s.sector - 1];
      const sky = g.createLinearGradient(0, 0, 0, b);
      sky.addColorStop(0, '#05041b');
      sky.addColorStop(0.6, '#33134f');
      sky.addColorStop(1, color);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffbb54';
      g.beginPath();
      g.arc(a, b * 0.92, u * 0.48, 0, 7);
      g.fill();
      for (let i = 0; i < 90; i++) {
        const x = (i * 287.7) % w;
        if (Math.abs(x - a) < u * 0.5) continue;
        const high = 10 + ((i * 74.3) % (b * 0.36));
        g.fillStyle = '#130c33';
        g.fillRect(x, b - high, 26, high);
        g.fillStyle = color;
        g.fillRect(x, b - high, 2, high);
      }
      g.fillStyle = '#0e0b24';
      g.fillRect(0, b, w, h - b);
      const path = (p: number[], fill: string, stroke = '') => {
        g.beginPath();
        for (let j = 0; j < p.length; j += 2) g.lineTo(p[j], p[j + 1]);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        if (stroke) {
          g.strokeStyle = stroke;
          g.stroke();
        }
      };
      for (let i = -14; i < 15; i++) {
        const x = a + (i + 0.5) * u * 1.55;
        path([a, b, x, h, x + 2, h], color);
      }
      for (let j = 0; j < 28; j++) {
        const y = b + 0.62 * h * (((j + t * 6) % 28) / 28) ** 3;
        g.fillStyle = color;
        g.fillRect(0, y, w, 1);
      }
      for (const obj of [...s.objects].reverse()) {
        const k = 12 / (12 + obj.z),
          x = a + obj.lane * u * k,
          y = b + h * 0.39 * k,
          r = u * 0.34 * k;
        if (obj.kind === 'wall') {
          g.fillStyle = '#ff285c';
          g.fillRect(x - r, y - r * 1.7, 2 * r, r * 1.7);
          g.fillStyle = 'white';
          g.fillRect(x - r, y - r * 1.7, 2 * r, 2);
        } else
          path(
            [x, y - r * 1.9, x + r * 0.6, y - r, x, y, x - r * 0.6, y - r],
            obj.kind === 'gem' ? '#5efff3' : '#fff863',
            '#fff',
          );
      }
      const x = a + s.x * u,
        y = h * 0.77,
        r = u * 0.4;
      path(
        [x, y - r, x + r, y + r * 0.45, x, y + r * 0.17, x - r, y + r * 0.45],
        s.hit ? '#ff3643' : '#ddedff',
        '#39fcff',
      );
      path([x, y - r * 0.7, x + r * 0.33, y, x - r * 0.33, y], '#242449');
      path(
        [
          x - r * 0.35,
          y + r * 0.15,
          x,
          y + r * (s.boost ? 1.9 : 0.85),
          x + r * 0.35,
          y + r * 0.15,
        ],
        '#68faff',
      );
      if (s.shield) {
        g.strokeStyle = '#8affff';
        g.beginPath();
        g.arc(x, y, r * 1.18, 0, 7);
        g.stroke();
      }
    },
  };
}
