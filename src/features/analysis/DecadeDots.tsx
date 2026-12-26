import { useT } from '../../content/i18n';
import { fmt, fmtSigned, withLevelUnits, withUnits } from '../../lib/format';
import { decadeDecimals, decadeMeans, niceExtent, type YearValue } from './plainFacts';

/** Axis tick: as many decimals as the clean number has. */
const tick = (v: number) => fmt(v, Math.min(3, (String(v).split('.')[1] ?? '').length));

/**
 * Decade averages as dots on one shared scale (a dot plot, not bars: the scale
 * does not start at zero and temperatures can be negative). A vertical guide
 * marks the first decade so the drift reads at a glance; values sit in an
 * aligned text column, so nothing depends on hovering.
 */
export function DecadeDots({ annual, units }: { annual: YearValue[]; units: string }) {
  const t = useT();
  const rows = decadeMeans(annual);
  if (rows.length < 2) return null;
  const dec = decadeDecimals(rows.map((r) => r.mean));
  const [lo, hi] = niceExtent(rows.map((r) => r.mean));
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const span = (r: (typeof rows)[number]) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`);
  const first = rows[0];
  const last = rows[rows.length - 1];
  // compare complete decades; an unfinished last decade (few, noisy years) is reported separately
  const lastFull = [...rows].reverse().find((r) => r.years === 10 && r !== first);
  const ref = lastFull ?? last;
  const diff = (r: (typeof rows)[number]) => withUnits(fmtSigned(r.mean - first.mean, dec), units);
  // one grid for every row (subgrid), so all tracks share the same width and scale
  return (
    <figure className="min-w-0" data-testid="decade-dots">
      <figcaption className="mb-2">
        <h4 className="text-[17px] font-semibold">{t.decades.title}</h4>
        <p className="mt-2 text-[15px] leading-normal text-ink-2">
          {t.decades.change(span(ref), diff(ref), span(first))}
          {ref !== last && <span className="block">{t.decades.soFar(span(last), diff(last))}</span>}
        </p>
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-3 text-[14px]">
        <ol className="col-span-4 grid grid-cols-subgrid">
          {rows.map((r) => {
            const partial = r.years < 10;
            return (
              <li key={r.from} className="col-span-4 grid grid-cols-subgrid items-center">
                <span className="num text-ink-3">{span(r)}</span>
                <span className="relative h-8" aria-hidden="true">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
                  <span className="absolute inset-y-0 w-px bg-line-strong" style={{ left: pos(first.mean) }} />
                  <span
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{
                      left: pos(r.mean),
                      background: partial ? 'var(--surface-1)' : 'var(--ink-1)',
                      border: '2px solid var(--ink-1)',
                      boxShadow: '0 0 0 3px var(--surface-1)',
                    }}
                  />
                </span>
                <span className="num text-right text-ink-1">{withLevelUnits(fmt(r.mean, dec), units)}</span>
                <span className="num text-ink-3">{partial ? `(${t.decades.years(r.years)})` : ''}</span>
              </li>
            );
          })}
        </ol>
        <div className="col-span-4 grid grid-cols-subgrid text-[12px] text-ink-3" aria-hidden="true">
          <span>{t.decades.scale}</span>
          <span className="num flex justify-between">
            <span>{tick(lo)}</span>
            <span>{withLevelUnits(tick(hi), units)}</span>
          </span>
          <span />
          <span />
        </div>
      </div>
      <p className="mt-2 text-[13px] text-ink-3">{t.decades.note}</p>
    </figure>
  );
}
