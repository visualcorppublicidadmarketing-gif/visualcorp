import type { CSSProperties } from 'react';
import { cursorLabels, type CursorLabelMode } from './cursorStates';

const orbitRadius = 26.5;
const letterSpacing = 1.25;

// Approximate glyph advances in SVG units. Keeping both arcs on the same
// centerline makes the lower label readable from left to right as well.
function advance(letter: string) {
  if (letter === ' ') return 3.2;
  if (/[ilIjtí]/.test(letter)) return 3.1;
  if (/[MWmw]/.test(letter)) return 7.1;
  return /[A-ZÑ]/.test(letter) ? 5.8 : 4.8;
}

function ArcLabel({ label, mode }: { label: string; mode: CursorLabelMode }) {
  const letters = Array.from(label);
  const widths = letters.map(letter => advance(letter) + letterSpacing);
  const total = widths.reduce((sum, width) => sum + width, 0);
  let offset = -total / 2;
  const glyphs = letters.map((letter, index) => {
    const distance = offset + widths[index] / 2;
    offset += widths[index];
    if (letter === ' ') return null;
    const angle = distance / orbitRadius;
    const degrees = angle * 180 / Math.PI;
    const x = 32 + orbitRadius * Math.sin(angle);
    const top = 32 - orbitRadius * Math.cos(angle);
    const bottom = 32 + orbitRadius * Math.cos(angle);
    return { letter, index, x, top, bottom, degrees };
  });
  return <g className={`vc-orbit__label vc-orbit__label--${mode}`} data-label={mode}>
    {(['top', 'bottom'] as const).map(side => <g key={side} data-side={side}>
      {glyphs.map(glyph => glyph && <g key={glyph.index}
        transform={`translate(${glyph.x} ${side === 'top' ? glyph.top : glyph.bottom}) rotate(${side === 'top' ? glyph.degrees : -glyph.degrees})`}>
        <text className="vc-orbit__letter" textAnchor="middle" y="3"
          style={{ '--letter-delay': `${glyph.index * 24}ms` } as CSSProperties}>{glyph.letter}</text>
      </g>)}
    </g>)}
  </g>;
}

const wavePath = Array.from({ length: 121 }, (_, i) => {
  const angle = i * Math.PI * 2 / 120;
  const radius = 20 + 1.7 * Math.sin(6 * angle);
  return `${i ? 'L' : 'M'}${(32 + radius * Math.cos(angle)).toFixed(2)},${(32 + radius * Math.sin(angle)).toFixed(2)}`;
}).join(' ') + ' Z';

export function CursorOrbit() {
  return <svg className="vc-orbit" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <g className="vc-orbit__type">
      {(Object.entries(cursorLabels) as Array<[CursorLabelMode, string]>)
        .map(([mode, label]) => <ArcLabel key={mode} mode={mode} label={label} />)}
    </g>
    <g className="vc-orbit__waves" fill="none" stroke="currentColor" strokeLinecap="round">
      <path className="vc-orbit__wave vc-orbit__wave--first" d={wavePath} strokeWidth="1.25" />
      <path className="vc-orbit__wave vc-orbit__wave--second" d={wavePath} strokeWidth=".8" />
    </g>
  </svg>;
}
