import { describe, expect, it } from 'vitest';
import { en } from './en';

/** Every static string in the dictionary (functions are checked separately below). */
function strings(o: unknown, out: string[] = []): string[] {
  if (typeof o === 'string') out.push(o);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out);
  return out;
}

// CLAUDE.md: never claim there is no trend — only that none was detected (yet).
const FORBIDDEN = /there is no (real )?(trend|change)|\b(shows?|finds?|found) no (trend|change)\b|\bproves? (that|there)/i;

describe('dictionary wording rules', () => {
  it('static strings never claim "there is no trend"', () => {
    const bad = strings(en).filter((s) => FORBIDDEN.test(s));
    expect(bad).toEqual([]);
  });
  it('plain-words sentences stay honest for every case', () => {
    const out = [
      en.plain.snr(0.4, 'year'),
      en.plain.snr(1.5, 'month'),
      en.plain.snr(3.2, 'year'),
      en.plain.ci('−0.1 °C', '+0.4 °C', 'both'),
      en.plain.ci('+0.1 °C', '+0.4 °C', 'up'),
      en.plain.ci('−0.4 °C', '−0.1 °C', 'down'),
      en.plain.testsAgree(true),
      en.plain.testsAgree(false),
      en.plain.recent({ side: 'high', top: 10, recent: 10, inRecent: 7, expected: 2.2 }),
      en.plain.extremes(2023, '15.7 °C', 1984, '12.0 °C'),
      en.steps.sigSub('p = 0.42', true),
      en.steps.looks('up', 'none'),
      en.steps.looks('down', 'clear'),
      en.steps.looks('up', 'slight'),
      en.region.summary('40–44° N, 72–76° E', 56),
      en.decades.change('2011–2020', '+1.5 °C', '1981–1990'),
    ];
    for (const s of out) expect(s).not.toMatch(FORBIDDEN);
    // a range that includes zero must say the direction is not settled
    expect(en.plain.ci('−0.1 °C', '+0.4 °C', 'both')).toMatch(/includes zero/);
    // the record count is compared with chance, not presented as proof
    expect(en.plain.recent({ side: 'low', top: 10, recent: 10, inRecent: 1, expected: 2.2 })).toMatch(/lowest.*chance alone would put about 2/);
  });
  it('formats dates without locale surprises', () => {
    expect(en.common.day('2026-11-04')).toBe('4 Nov 2026');
    expect(en.common.day('nonsense')).toBe('nonsense');
  });
});
