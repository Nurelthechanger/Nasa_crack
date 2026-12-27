/**
 * An answer in words. The numbers and the verdict come from the statistical
 * tests; the network only chose the topic, the direction asked about and the
 * language. Pure, so that every case can be tested.
 */
import type { Direction, Kind } from '../../ai/model';
import type { AskTexts, Share } from '../../content/i18n/en.ask';
import { CATALOG, type VarCode } from '../../data/catalog';
import type { ScanRow } from '../../workers/analysisCore';
import { reportNumbers, type ModelResult } from '../analysis/model';

const NBSP = '\u00a0';

/** Two digits are enough for "about": 1.34 → 1.3, 123.4 → 120. */
export function amount(x: number, code: VarCode, T: AskTexts): string {
  const v = Math.abs(x);
  const n = v >= 100 ? String(Math.round(v / 10) * 10) : String(Number(v.toPrecision(2)));
  const units = T.units(n, CATALOG[code].annualUnits);
  return `${n.replace('.', T.decimal)}${units && NBSP + units}`;
}

export function share(p: number, T: AskTexts): Share {
  if (p < 0.001) return { size: 'less', value: `0${T.decimal}1` };
  if (p > 0.95) return { size: 'more', value: '95' };
  return { size: 'about', value: p < 0.01 ? (p * 100).toFixed(1).replace('.', T.decimal) : String(Math.round(p * 100)) };
}

export type Settled = 'yes' | 'opposite' | 'plain' | keyof AskTexts['unsettled'];

export interface Answer {
  /** What the tests say about the question. */
  settled: Settled;
  headline: string;
  details: string[];
}

/** `exact`: the tests looked at just what was asked, not at the whole year for a season or at the capital for a country. */
export function answerTo(asked: { direction: Direction; kind: Kind; exact?: boolean }, m: ModelResult, code: VarCode, T: AskTexts): Answer {
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  if (tr.warnings.includes('constant')) return { settled: 'constant', headline: T.unsettled.constant, details: [] };
  if (tr.verdict === 'insufficient') return { settled: 'insufficient', headline: T.unsettled.insufficient, details: [] };
  const up = r.total > 0;
  const sentence = T.vars[code][up ? 'up' : 'down'](amount(r.total, code, T));
  const chance = T.chance(share(tr.p, T));
  const open = tr.verdict !== 'significant' ? tr.verdict : tr.agreement !== 'agree' ? 'split' : tr.warnings.includes('possible-step') ? 'step' : null;
  if (open) return { settled: open, headline: T.unsettled[open], details: [T.measured(sentence), chance, ...(open === 'not-significant' ? [T.notTheSame] : [])] };
  // "yes" and "no" only to a question about what has happened, and only if exactly that was tested
  const settled = asked.exact === false || asked.kind !== 'trend' || asked.direction === 'open' ? 'plain' : (asked.direction === 'up') === up ? 'yes' : 'opposite';
  const opener = settled === 'plain' ? '' : `${T[settled]} `;
  return { settled, headline: `${opener}${sentence}.`, details: [T.perDecade((up ? '+' : '−') + amount(r.perDecade, code, T)), chance] };
}

/** "What has changed?": the variables that pass the check for many tests and do not look like a jump of the data. */
export function clearChanges(rows: ScanRow[], T: AskTexts): { headline: string; tested: number; clear: { code: VarCode; sentence: string }[] } {
  const clear = rows.filter((r) => r.verdict === 'significant' && !r.warnings.includes('possible-step') && !r.warnings.includes('constant'));
  return {
    headline: T.many(clear.length, rows.length),
    tested: rows.length,
    clear: clear.map((r) => ({ code: r.code, sentence: `${T.vars[r.code][r.totalChange > 0 ? 'up' : 'down'](amount(r.totalChange, r.code, T))}.` })),
  };
}
