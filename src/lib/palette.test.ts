import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_CODES } from '../data/catalog';
import { VERDICT_DASH } from '../components/VerdictLabel';
import { DIVERGING, toneColor, toneOf } from './palette';

const css = readFileSync(join(process.cwd(), 'src/styles/index.css'), 'utf8');

describe('colour = direction, line style = evidence', () => {
  it('names the direction of a change', () => {
    expect(toneOf(0.3, 'T2M')).toBe('warm');
    expect(toneOf(-0.3, 'T2M')).toBe('cool');
    expect(toneOf(1, 'SNODP')).toBe('wet');
    expect(toneOf(-1, 'PRECTOTCORR')).toBe('dry');
    expect(toneOf(1, 'WS2M')).toBe('more');
    expect(toneOf(-7, 'CLOUD_AMT')).toBe('less');
    expect(toneOf(0, 'T2M')).toBe('flat');
  });
  it('fewer frost days is warmer', () => {
    expect(toneOf(-3, 'FROST_DAYS')).toBe('warm');
    expect(toneOf(3, 'FROST_DAYS')).toBe('cool');
  });
  it('every variable, and an uploaded file, has a colour for up and for down', () => {
    for (const code of [...ALL_CODES, 'my-file.csv']) {
      const [up, down] = [toneOf(1, code), toneOf(-1, code)];
      expect(up).not.toBe(down);
      for (const tone of [up, down]) expect(css).toContain(`${toneColor(tone).slice(4, -1)}:`);
    }
  });
  it('the light theme uses the end colours of the map scales', () => {
    const light = css.slice(css.indexOf(":root[data-theme='light']"));
    const ends = Object.values(DIVERGING).flatMap((s) => [s[0], s[s.length - 1]]);
    for (const hex of ends) expect(light).toContain(hex);
  });
  it('each verdict that can be reached has its own line', () => {
    expect(VERDICT_DASH.significant).toBeNull();
    expect(VERDICT_DASH.suggestive).not.toEqual(VERDICT_DASH['not-significant']);
  });
});
