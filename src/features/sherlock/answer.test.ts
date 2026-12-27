import { describe, expect, it } from 'vitest';
import type { Direction, Kind, Lang } from '../../ai/model';
import { ASK } from '../../content/i18n/ask';
import { CATALOG, VAR_CODES, type VarCode } from '../../data/catalog';
import type { MonthlyRecord } from '../../stats';
import type { ScanRow } from '../../workers/analysisCore';
import { buildModel } from '../analysis/model';
import { amount, answerTo, clearChanges, share } from './answer';

const LANGS: Lang[] = ['en', 'ru', 'ky'];
/** 40 years of months: a yearly step, repeatable noise and, if asked for, a jump. */
const record = (perYear: number, noise: number, jump = 0): MonthlyRecord[] =>
  Array.from({ length: 480 }, (_, i) => {
    const y = Math.floor(i / 12);
    const wobble = Math.sin(y * 12.9898) * 43758.5453;
    return { year: 1981 + y, month: (i % 12) + 1, value: 10 + perYear * y + noise * (wobble - Math.floor(wobble) - 0.5) + (y >= 20 ? jump : 0) };
  });
const model = (recs: MonthlyRecord[], code: VarCode = 'T2M') => buildModel(recs, CATALOG[code], [1981, 2020], 'annual', false);
const warmer = model(record(0.05, 0.2));
const cooler = model(record(-0.05, 0.2));
const unclear = model(record(0.0005, 3));
const ask = (direction: Direction, m = warmer, lang: Lang = 'en', kind: Kind = 'trend') => answerTo({ direction, kind }, m, 'T2M', ASK[lang]);

describe('an answer in words', () => {
  it('says yes, no or neither, by what was asked and what was measured', () => {
    expect(ask('up').headline).toMatch(/^Yes\. It got warmer by about [\d.]+\u00a0°C\.$/);
    expect(ask('down').headline).toMatch(/^No, the other way round\. It got warmer/);
    expect(ask('open').headline).toMatch(/^It got warmer/);
    expect(ask('down', cooler, 'ru').headline).toMatch(/^Да\. Стало холоднее примерно на [\d,]+\u00a0°C\.$/);
    expect(ask('up', cooler, 'ky').headline).toMatch(/^Жок, тескерисинче\. Аба болжол менен [\d,]+\u00a0°C салкындады\.$/);
  });
  it('never says yes to a forecast or a cause', () => {
    for (const kind of ['forecast', 'cause'] as const) expect(ask('up', warmer, 'en', kind).settled).toBe('plain');
  });
  it('gives no yes or no when it tested whole years for a season, or the capital for a country', () => {
    expect(answerTo({ direction: 'up', kind: 'trend', exact: false }, warmer, 'T2M', ASK.en).headline).toMatch(/^It got warmer/);
  });
  it('gives the number of the test', () => {
    const total = warmer.analysis.trend.totalChange;
    expect(ask('open').headline).toContain(`${Number(total.toPrecision(2))}\u00a0°C`);
  });
  it('does not call an unclear record a yes or a no', () => {
    for (const lang of LANGS) {
      const a = ask('up', unclear, lang);
      expect(a.settled).toBe('not-significant');
      expect(a.headline).toBe(ASK[lang].unsettled['not-significant']);
      expect(a.details).toContain(ASK[lang].notTheSame);
    }
  });
  it('a jump and a constant record are named as such', () => {
    expect(ask('up', model(record(0, 0.2, 2))).settled).toBe('step');
    expect(ask('up', model(record(0, 0))).settled).toBe('constant');
  });
  // CLAUDE.md: never claim there is no trend, in any language
  it('never claims that nothing changes', () => {
    const bad = /there is no (real )?(trend|change)|no change\b(?! or)|(?<!обнаружен. )(тренда|изменений) нет|нет (тренда|изменени)|не изменил|ничего не (меняется|изменилось)(?!»| ?, такой)|(тренд|өзгөрүү) жок/i;
    for (const lang of LANGS) {
      const T = ASK[lang];
      const said = [...Object.values(T.unsettled), T.many(0, 19), T.manyNote(19), ...ask('up', unclear, lang).details];
      for (const s of said) expect(s.replace(T.notTheSame, ''), s).not.toMatch(bad);
    }
  });
});

describe('wording', () => {
  it('has a different sentence for a rise and a fall of every variable', () => {
    for (const lang of LANGS)
      for (const code of VAR_CODES) {
        const { name, up, down } = ASK[lang].vars[code];
        expect(name).toBeTruthy();
        expect(up('5')).toContain('5');
        expect(up('5')).not.toBe(down('5'));
      }
  });
  it('writes amounts as the language does', () => {
    expect(amount(1.34, 'T2M', ASK.ru)).toBe('1,3\u00a0°C');
    expect(amount(-123.4, 'PRECTOTCORR', ASK.en)).toBe('120\u00a0mm');
    expect(amount(1, 'FROST_DAYS', ASK.en)).toBe('1\u00a0day');
    expect(['1', '3', '12', '21', '5.5'].map((x) => amount(Number(x), 'FROST_DAYS', ASK.ru).split('\u00a0')[1])).toEqual(['день', 'дня', 'дней', 'день', 'дня']);
    expect(amount(5, 'CLOUD_AMT', ASK.ru)).toBe('5\u00a0процентных пунктов');
    expect(amount(0.034, 'GWETTOP', ASK.ky)).toBe('0,034');
  });
  it('writes the chance as in the rest of the site', () => {
    expect(ASK.en.chance(share(0.0002, ASK.en))).toContain('less than 0.1% of the time');
    expect(ASK.ru.chance(share(0.034, ASK.ru))).toContain('примерно в 3 % случаев');
    expect(ASK.ky.chance(share(0.0052, ASK.ky))).toContain('0,5 пайыз');
  });
});

describe('everything at once', () => {
  const row = (code: VarCode, o: Partial<ScanRow>) => ({ code, verdict: 'significant', warnings: [], totalChange: 1, ...o }) as unknown as ScanRow;
  it('lists what passed the stricter check and is not a jump', () => {
    const all = clearChanges([row('T2M', {}), row('SNODP', { totalChange: -2 }), row('CLOUD_AMT', { warnings: ['possible-step'] }), row('WS2M', { verdict: 'suggestive' })], ASK.ru);
    expect(all.clear.map((x) => x.code)).toEqual(['T2M', 'SNODP']);
    expect(all.clear[1].sentence).toMatch(/^Снег стал тоньше/);
    expect(all.headline).toBe('Заметно изменились показатели: 2 из 4.');
  });
});
