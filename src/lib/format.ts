/** Number formatting helpers (all user-visible numbers go through these). */

/** Keeps a number and what belongs to it on one line. */
const NBSP = '\u00a0';

/** Decimals that keep ~2–3 significant digits without exponent notation. */
export function autoDecimals(x: number): number {
  const a = Math.abs(x);
  if (!Number.isFinite(a) || a === 0) return 2;
  if (a >= 100) return 0;
  if (a >= 10) return 1;
  if (a >= 0.1) return 2;
  return Math.min(6, Math.ceil(-Math.log10(a)) + 1);
}

export function fmt(x: number, decimals = autoDecimals(x)): string {
  if (!Number.isFinite(x)) return '—';
  const s = x.toFixed(decimals);
  return s === '-0' || /^-0\.0*$/.test(s) ? s.slice(1) : s.replace('-', '−');
}

export function fmtSigned(x: number, decimals = autoDecimals(x)): string {
  if (!Number.isFinite(x)) return '—';
  const s = fmt(Math.abs(x), decimals);
  if (Number(Math.abs(x).toFixed(decimals)) === 0) return s;
  return (x > 0 ? '+' : '−') + s;
}

/** The verdict changes at these p-values, so rounding must not carry a number across one. */
const P_LIMITS = [0.05, 0.1];

export function fmtP(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p < 0.001) return '< 0.001';
  let decimals = p < 0.01 ? 3 : 2;
  while (decimals < 6 && P_LIMITS.some((limit) => Number(p.toFixed(decimals)) < limit !== p < limit)) decimals++;
  return p.toFixed(decimals);
}

/** "p < 0.001" or "p = 0.034". */
export function fmtPEq(p: number, sym = 'p'): string {
  if (!Number.isFinite(p)) return `${sym} = —`;
  return (p < 0.001 ? `${sym} < 0.001` : `${sym} = ${fmtP(p)}`).replaceAll(' ', NBSP);
}

export function fmtCoord(x: number, pos: string, neg: string): string {
  return `${Math.abs(x).toFixed(2)}° ${x >= 0 ? pos : neg}`;
}

export function fmtLatLon(lat: number, lon: number): string {
  return `${fmtCoord(lat, 'N', 'S')}, ${fmtCoord(lon, 'E', 'W')}`;
}

/** What is written after a change in these units: "°C", "% pts", nothing for 0–1 fractions. */
export function changeUnits(units: string): string {
  if (units === '0–1') return '';
  return units === '%' ? `%${NBSP}pts` : units;
}

export function withUnits(value: string, units: string): string {
  const u = changeUnits(units);
  return u ? `${value}${NBSP}${u}` : value;
}

/** Decimal year → epoch milliseconds (UTC). */
export function decimalYearToMs(t: number): number {
  const y = Math.floor(t);
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return start + (t - y) * (end - start);
}

/** The visitor's own calendar day as "2026-12-25" (toISOString would give the UTC day). */
export function localDay(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function relativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** A level (not a change) with its units: "12.3 °C", "61%", "0.42" for 0–1 fractions. */
export function withLevelUnits(value: string, units: string): string {
  if (!units || units === '0–1') return value;
  if (units === '%') return `${value}%`;
  return `${value}${NBSP}${units}`;
}
