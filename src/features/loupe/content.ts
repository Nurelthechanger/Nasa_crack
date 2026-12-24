/**
 * What is seen through the glass: a few years of the series redrawn from the
 * data with lens distortion, so lines stay sharp at any magnification.
 */
import type { ChartModel } from '../analysis/model';
import type { ChartToggles } from '../../state/store';
import { VERDICT_DASH } from '../../components/VerdictLabel';
import type { Tone } from '../../lib/palette';
import { decimalYear, fisheye, HALF_SPAN } from './lens';

export interface Palette {
  bg: string;
  ink1: string;
  ink3: string;
  line: string;
  raw: string;
  ma: string;
  annual: string;
  trend: string;
}

export function readPalette(tone: Tone): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    bg: v('--bg'),
    ink1: v('--ink-1'),
    ink3: v('--ink-3'),
    line: v('--line'),
    raw: v('--ink-3'),
    ma: v('--series-ma'),
    annual: v('--series-annual'),
    trend: v(`--tone-${tone}`),
  };
}

type Pt = [number, number | null];

/** `size` = lens diameter in CSS px; `year` = decimal year at the centre. */
export function drawLens(ctx: CanvasRenderingContext2D, size: number, dpr: number, model: ChartModel, show: ChartToggles, year: number, pal: Palette) {
  const c = size / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, size, size);

  const near = <T extends Pt>(list: T[]) =>
    list.flatMap((p) => {
      const u = (decimalYear(p[0]) - year) / HALF_SPAN;
      return Math.abs(u) <= 1.15 ? [{ u, v: p[1] }] : [];
    });
  const raw = show.raw ? near(model.monthly) : [];
  const ma = show.ma ? near(model.ma) : [];
  const annual = show.annual ? near(model.annual) : [];
  const trend = show.trend ? near(model.trend) : [];

  const vals = [raw, ma, annual, trend].flatMap((l) => l.flatMap((p) => (p.v === null ? [] : [p.v])));
  let lo = vals.length ? Math.min(...vals) : 0;
  let hi = vals.length ? Math.max(...vals) : 1;
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const x = (u: number) => c + fisheye(Math.max(-1, Math.min(1, u))) * c;
  const y = (v: number) => c + size * 0.27 - ((v - lo) / (hi - lo)) * size * 0.52;

  // year boundaries and labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let yr = Math.ceil(year - HALF_SPAN); yr <= year + HALF_SPAN; yr++) {
    const px = x((yr - year) / HALF_SPAN);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, size * 0.14);
    ctx.lineTo(px, size * 0.86);
    ctx.stroke();
  }
  const centreYear = Math.floor(year);
  for (let yr = centreYear - 2; yr <= centreYear + 2; yr++) {
    const u = (yr + 0.5 - year) / HALF_SPAN;
    if (Math.abs(u) > 0.8) continue;
    const on = yr === centreYear;
    ctx.font = `500 ${on ? 17 : 10}px 'Inter Variable', system-ui, sans-serif`;
    ctx.fillStyle = on ? pal.ink1 : pal.ink3;
    ctx.fillText(String(yr), x(u), size * 0.12);
  }

  const stroke = (list: { u: number; v: number | null }[], color: string, width: number, alpha = 1) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (const p of list) {
      if (p.v === null) pen = false;
      else if (pen) ctx.lineTo(x(p.u), y(p.v));
      else {
        ctx.moveTo(x(p.u), y(p.v));
        pen = true;
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  stroke(raw, pal.raw, 1.25, 0.8);
  ctx.fillStyle = pal.raw;
  for (const p of raw) {
    if (p.v === null || Math.abs(p.u) > 1) continue;
    ctx.beginPath();
    ctx.arc(x(p.u), y(p.v), 2.1 * (1 - 0.55 * Math.abs(p.u)), 0, Math.PI * 2);
    ctx.fill();
  }
  stroke(ma, pal.ma, 2.5);
  ctx.setLineDash(VERDICT_DASH[model.verdict] ?? []);
  stroke(trend, pal.trend, 2.5);
  ctx.setLineDash([]);
  for (const p of annual) {
    if (p.v === null || Math.abs(p.u) > 0.95) continue;
    ctx.beginPath();
    ctx.arc(x(p.u), y(p.v), 6 * (1 - 0.4 * Math.abs(p.u)), 0, Math.PI * 2);
    ctx.fillStyle = pal.annual;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.bg;
    ctx.stroke();
  }

  // hairline at the centre
  ctx.strokeStyle = pal.ink1;
  ctx.globalAlpha = 0.35;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(c, size * 0.2);
  ctx.lineTo(c, size * 0.88);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}
