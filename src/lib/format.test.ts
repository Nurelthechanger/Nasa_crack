import { afterEach, describe, expect, it, vi } from 'vitest';
import { fmtPEq, localDay, withLevelUnits, withUnits } from './format';

describe('numbers and what belongs to them', () => {
  it('never lets a line break between a number and its unit', () => {
    expect(withUnits('+0.30', '°C')).toBe('+0.30\u00a0°C');
    expect(withUnits('−7.49', '%')).toBe('−7.49\u00a0%\u00a0pts');
    expect(withLevelUnits('61', '%')).toBe('61%');
    expect(withUnits('+0.02', '0–1')).toBe('+0.02');
    expect(fmtPEq(0.034)).toBe('p\u00a0=\u00a00.03');
    expect(fmtPEq(0.0001)).toBe('p\u00a0<\u00a00.001');
  });
});

describe('localDay', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('is the visitor’s calendar day, not the UTC one', () => {
    vi.stubEnv('TZ', 'Asia/Bishkek');
    expect(localDay(new Date('2026-12-24T18:30:00Z'))).toBe('2026-12-25');
  });
});
