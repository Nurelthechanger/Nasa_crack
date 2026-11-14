import type { Verdict } from '../stats/analyze';
import { useT } from '../content/i18n';

export const VERDICT_GLYPH: Record<Verdict, string> = { significant: '✓', suggestive: '~', 'not-significant': '?', insufficient: '∅' };

/** Verdict stamp: shape (double / dashed / dotted border) + glyph + text, never colour alone. */
export function Stamp({ verdict, size = 'md', animate = true, live = true }: { verdict: Verdict; size?: 'sm' | 'md' | 'lg'; animate?: boolean; /** false = a fixed label in a list or report (not announced as a change) */ live?: boolean }) {
  const t = useT();
  const fs = size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-[10px]' : 'text-sm';
  return (
    <span className={`stamp stamp-${verdict} ${fs} ${animate ? 'stamp-land' : ''}`} role={live ? 'status' : 'img'} aria-label={`Verdict: ${t.verdict.label[verdict]}`}>
      <span aria-hidden="true">{VERDICT_GLYPH[verdict]}</span>
      {t.verdict.label[verdict]}
    </span>
  );
}
