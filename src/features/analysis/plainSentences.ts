/**
 * The trend numbers translated into short sentences (wording lives in the
 * dictionary). Shared by the verdict panel and Sherlock's PDF report.
 */
import type { Dict } from '../../content/i18n';
import { fmt, fmtSigned, withLevelUnits, withUnits } from '../../lib/format';
import type { TrendAnalysis } from '../../stats/analyze';
import { reportNumbers, type ModelResult } from './model';
import { extremes, recentRecords } from './plainFacts';

export interface PlainSentence {
  key: 'snr' | 'ci' | 'tests' | 'recent' | 'extremes';
  text: string;
  /** The two tests disagree: show as a caution. */
  warn?: boolean;
}

/** What the verdict means. "Strong evidence" is only for a steady change that both tests find. */
export function verdictMeaning({ verdict, agreement, warnings }: Pick<TrendAnalysis, 'verdict' | 'agreement' | 'warnings'>, t: Dict): string {
  if (verdict === 'significant' && agreement !== 'agree') return t.verdict.explainSplit;
  if (verdict === 'significant' && warnings.includes('possible-step')) return t.verdict.explainStep;
  return t.verdict.explain[verdict];
}

/** The same without the limits of p, for the answer at the top: words first, the p-value on its own line. */
export function verdictShort({ verdict, agreement, warnings }: Pick<TrendAnalysis, 'verdict' | 'agreement' | 'warnings'>, t: Dict): string {
  if (verdict === 'significant' && agreement !== 'agree') return t.verdict.shortSplit;
  if (verdict === 'significant' && warnings.includes('possible-step')) return t.verdict.shortStep;
  return t.verdict.short[verdict];
}

export function plainSentences(m: ModelResult, units: string, t: Dict): PlainSentence[] {
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  const per = (x: number) => withUnits(fmtSigned(x), units);
  const level = (x: number) => withLevelUnits(fmt(x), units);
  const items: PlainSentence[] = [];
  if (Number.isFinite(tr.signalToNoise)) items.push({ key: 'snr', text: t.plain.snr(Math.abs(tr.signalToNoise), m.analysis.basis === 'annual' ? 'year' : 'month') });
  if (r.ci.every(Number.isFinite)) items.push({ key: 'ci', text: t.plain.ci(per(r.ci[0]), per(r.ci[1]), r.ci[0] > 0 ? 'up' : r.ci[1] < 0 ? 'down' : 'both') });
  if (tr.agreement === 'agree') items.push({ key: 'tests', text: t.plain.testsAgree(tr.verdict === 'significant') });
  else items.push({ key: 'tests', text: tr.agreement === 'direction-differs' ? t.stats.disagreeDirection : t.stats.disagreeSignificance, warn: true });
  const dir = r.perDecade > 0 ? 1 : r.perDecade < 0 ? -1 : 0;
  const rec = dir ? recentRecords(m.annualRecords, dir) : null;
  if (rec) items.push({ key: 'recent', text: t.plain.recent(rec) });
  const ex = extremes(m.annualRecords);
  if (ex) items.push({ key: 'extremes', text: t.plain.extremes(ex.max.year, level(ex.max.value), ex.min.year, level(ex.min.value)) });
  return items;
}
