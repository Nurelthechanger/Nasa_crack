import type { Verdict } from '../stats/analyze';
import { VERDICT_DASH } from '../lib/palette';

export interface SparkSeries {
  points: [number, number][];
  /** Colour of the trend line (direction of the change). */
  color: string;
  verdict: Verdict;
}

/** Least-squares line through the points. */
function fit(pts: [number, number][]): (x: number) => number {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const b = sxx ? pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx : 0;
  return (x) => my + b * (x - mx);
}

/** Yearly values and their trend line, as wide as its container. Several series share both axes. */
export function Sparkline({ series, height = 40, label }: { series: SparkSeries[]; height?: number; label: string }) {
  const lines = series.map((s) => ({ ...s, points: s.points.filter((p) => Number.isFinite(p[1])) })).filter((s) => s.points.length > 1);
  const xs = lines.flatMap((s) => s.points.map((p) => p[0]));
  const ys = lines.flatMap((s) => s.points.map((p) => p[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const W = 200;
  const x = (v: number) => (((v - x0) / (x1 - x0 || 1)) * W).toFixed(1);
  const y = (v: number) => (height - 4 - ((v - y0) / (y1 - y0 || 1)) * (height - 8)).toFixed(1);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block w-full overflow-visible" style={{ height }} role="img" aria-label={label}>
      {lines.map((s, i) => (
        <path key={i} d={s.points.map((p, k) => `${k ? 'L' : 'M'}${x(p[0])} ${y(p[1])}`).join('')} fill="none" stroke="var(--line-strong)" strokeWidth="1.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      ))}
      {lines.map((s, i) => {
        const line = fit(s.points);
        const [a, b] = [s.points[0][0], s.points[s.points.length - 1][0]];
        return (
          <path key={i} d={`M${x(a)} ${y(line(a))}L${x(b)} ${y(line(b))}`} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeDasharray={VERDICT_DASH[s.verdict]?.join(' ')} vectorEffect="non-scaling-stroke" />
        );
      })}
    </svg>
  );
}
