import type { Verdict } from '../stats/analyze';
import { useT } from '../content/i18n';

/**
 * Line style = strength of evidence, everywhere a trend line is drawn: solid
 * is significant, dashed suggestive, dotted not significant yet. [dash, gap]
 * in px for lines with round caps.
 */
export const VERDICT_DASH: Record<Verdict, [number, number] | null> = { significant: null, suggestive: [7, 6], 'not-significant': [0.1, 6], insufficient: [0.1, 6] };

/** A piece of the trend line a verdict stands for. */
export function VerdictLine({ verdict }: { verdict: Verdict }) {
  if (verdict === 'insufficient') return null;
  return (
    <svg width="26" height="6" viewBox="0 0 26 6" aria-hidden="true" className="shrink-0 self-center">
      <path d="M2 3H24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={VERDICT_DASH[verdict]?.join(' ')} />
    </svg>
  );
}

/** The verdict in one word, led by its line. */
export function VerdictLabel({ verdict, live = true, className = '' }: { verdict: Verdict; /** false = a fixed label in a list or report (not announced as a change) */ live?: boolean; className?: string }) {
  const t = useT();
  return (
    <span className={`inline-flex items-baseline gap-2 whitespace-nowrap ${className}`} role={live ? 'status' : 'img'} aria-label={`Verdict: ${t.verdict.label[verdict]}`}>
      <VerdictLine verdict={verdict} />
      {t.verdict.label[verdict]}
    </span>
  );
}
