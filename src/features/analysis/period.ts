/**
 * The analysis period: whole years, at least three of them.
 */
export const MIN_SPAN = 2;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * The period after a year was entered in the From or To box. The entered year
 * wins: if it passes the other end, that end opens up to the edge of the record.
 */
export function periodWith(end: 'from' | 'to', year: number, [from, to]: [number, number], [first, last]: [number, number]): [number, number] {
  if (end === 'from') {
    const y = clamp(year, first, last - MIN_SPAN);
    return [y, to - y >= MIN_SPAN ? to : last];
  }
  const y = clamp(year, first + MIN_SPAN, last);
  return [y - from >= MIN_SPAN ? from : first, y];
}
