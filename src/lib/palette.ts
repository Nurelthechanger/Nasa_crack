/**
 * Colour-blind-safe diverging palettes (ColorBrewer 9-class RdBu, BrBG, PuOr),
 * ordered negative → positive. See docs/DESIGN.md.
 */
import { CATALOG, type PaletteFamily, type VarCode } from '../data/catalog';
import type { Verdict } from '../stats/analyze';

export const DIVERGING: Record<PaletteFamily, string[]> = {
  // blue (cooling) → red (warming)
  temperature: ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b'],
  // brown (drier) → teal (wetter)
  moisture: ['#8c510a', '#bf812d', '#dfc27d', '#f6e8c3', '#f5f5f5', '#c7eae5', '#80cdc1', '#35978f', '#01665e'],
  // orange → purple
  neutral: ['#b35806', '#e08214', '#fdb863', '#fee0b6', '#f7f7f7', '#d8daeb', '#b2abd2', '#8073ac', '#542788'],
};

/** Variables where a positive slope means "colder" (drawn with the cool pole). */
const INVERTED: Partial<Record<VarCode, boolean>> = { FROST_DAYS: true };

export function familyOf(code: string): PaletteFamily {
  return (CATALOG as Record<string, { palette: PaletteFamily }>)[code]?.palette ?? 'neutral';
}

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Continuous colour for a value on a symmetric scale [−max, +max]. */
export function divergingColor(value: number, max: number, code: string): string {
  const stops = DIVERGING[familyOf(code)];
  if (!Number.isFinite(value) || !(max > 0)) return stops[4];
  let v = Math.max(-1, Math.min(1, value / max));
  if (INVERTED[code as VarCode]) v = -v;
  const pos = ((v + 1) / 2) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  return mix(stops[i], stops[i + 1], pos - i);
}

/**
 * Which way a change goes. Every tone is one colour (--tone-* in index.css)
 * and paints the number, the arrow and the trend line of that change alike.
 */
export type Tone = 'warm' | 'cool' | 'wet' | 'dry' | 'more' | 'less' | 'flat';

const TONES: Record<PaletteFamily, { up: Tone; down: Tone }> = {
  temperature: { up: 'warm', down: 'cool' },
  moisture: { up: 'wet', down: 'dry' },
  neutral: { up: 'more', down: 'less' },
};

export function toneOf(slope: number, code: string): Tone {
  const { up, down } = TONES[familyOf(code)];
  const s = INVERTED[code as VarCode] ? -slope : slope;
  return s > 0 ? up : s < 0 ? down : 'flat';
}

export const toneColor = (tone: Tone) => `var(--tone-${tone})`;

/**
 * Line style = strength of evidence, everywhere a trend line is drawn: solid
 * is significant, dashed suggestive, dotted not significant yet. [dash, gap]
 * in px for lines with round caps.
 */
export const VERDICT_DASH: Record<Verdict, [number, number] | null> = { significant: null, suggestive: [7, 6], 'not-significant': [0.1, 6], insufficient: [0.1, 6] };
