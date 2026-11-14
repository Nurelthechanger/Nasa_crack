import { useT } from '../../content/i18n';
import { Icon } from '../../components/Icon';
import { Stamp, VERDICT_GLYPH } from '../../components/Stamp';
import type { Verdict } from '../../stats/analyze';
import type { Block, ChartData, ReportDoc } from './report';

const VERDICT_VAR: Record<Verdict, string> = {
  significant: 'var(--stamp-sig)',
  suggestive: 'var(--stamp-sug)',
  'not-significant': 'var(--stamp-ns)',
  insufficient: 'var(--ink-3)',
};

/** Yearly values and the trend line, as in the PDF. */
function MiniChart({ c, note }: { c: ChartData; note: string }) {
  const W = 480;
  const H = 96;
  const ys = [...c.values, ...(c.trend ?? [])];
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const first = c.years[0];
  const last = c.years[c.years.length - 1];
  const x = (yr: number) => ((yr - first) / (last - first || 1)) * W;
  const y = (v: number) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 12);
  return (
    <figure className="my-2">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full" role="img" aria-label={note}>
        <path d={c.years.map((yr, i) => `${i ? 'L' : 'M'}${x(yr).toFixed(1)} ${y(c.values[i]).toFixed(1)}`).join(' ')} fill="none" stroke="var(--series-annual)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {c.trend && <path d={`M0 ${y(c.trend[0]).toFixed(1)} L${W} ${y(c.trend[1]).toFixed(1)}`} fill="none" stroke="var(--series-trend)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />}
      </svg>
      <figcaption className="num flex justify-between text-[11px] text-ink-3">
        <span>{first}</span>
        <span>{note}</span>
        <span>{last}</span>
      </figcaption>
    </figure>
  );
}

function BlockView({ b }: { b: Block }) {
  const t = useT();
  const R = t.sherlock.report;
  switch (b.kind) {
    case 'heading':
      return <h4 className="mt-6 border-b border-line pb-1 text-[17px] font-semibold">{b.text}</h4>;
    case 'paragraph':
      return <p className={b.muted ? 'text-[13px] text-ink-3' : 'text-ink-1'}>{b.text}</p>;
    case 'bullets':
      return (
        <ul className="list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">
          {b.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      );
    case 'meta':
      return (
        <dl className="grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-[7.5rem_1fr]">
          {b.rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="eyebrow pt-0.5">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      );
    case 'tally':
      return (
        <ul className="grid grid-cols-3 gap-2">
          {b.items.map((i) => (
            <li key={i.verdict} className="rounded-lg bg-surface-2 px-3 py-2" style={{ boxShadow: `inset 3px 0 0 ${VERDICT_VAR[i.verdict]}` }}>
              <div className="text-[26px] font-semibold leading-none">{i.value}</div>
              <div className="mt-1 text-[12px] text-ink-2">
                <span aria-hidden="true">{VERDICT_GLYPH[i.verdict]}</span> {i.label}
              </div>
            </li>
          ))}
        </ul>
      );
    case 'finding': {
      const f = b.finding;
      return (
        <article className="border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-[15px] font-semibold">{f.title}</h5>
            <Stamp verdict={f.verdict} size="sm" animate={false} live={false} />
          </div>
          <p className="mt-1 text-[13px] text-ink-2">
            <strong className="text-ink-1">{R.why}:</strong> {f.reason}
          </p>
          <p className="text-[13px] text-ink-2">
            <strong className="text-ink-1">{R.what}:</strong> {f.definition}
          </p>
          <p className="mt-2 font-semibold">{f.headline}</p>
          {f.chance && <p className="text-[14px] text-ink-2">{f.chance}</p>}
          {f.chart && <MiniChart c={f.chart} note={f.chartNote} />}
          {f.facts.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2 marker:text-ink-3">
              {f.facts.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {f.cautions.map((c) => (
            <p key={c} className="mt-2 flex gap-2 rounded-lg border border-[color-mix(in_srgb,var(--stamp-sug)_45%,transparent)] p-2.5 text-[13px] text-ink-2">
              <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-stamp-sug" />
              <span>
                <strong className="text-ink-1">{R.caution}:</strong> {c}
              </span>
            </p>
          ))}
        </article>
      );
    }
    case 'table':
      return (
        <div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-ink-3">
                <tr>
                  {b.head.map((h) => (
                    <th key={h} scope="col" className="border-b border-line-strong px-2 py-1 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r) => (
                  <tr key={r.code} className="border-b border-line">
                    <th scope="row" className={`px-2 py-1 text-left ${r.verdict === 'significant' && !r.weaker && !r.jump ? 'font-semibold' : 'font-normal'}`}>
                      {r.name}
                    </th>
                    <td className="num whitespace-nowrap px-2 py-1 text-ink-2">{r.perDecade}</td>
                    <td className="num whitespace-nowrap px-2 py-1 text-ink-2">{r.total}</td>
                    <td className="whitespace-nowrap px-2 py-1">
                      <span aria-hidden="true" className="mr-1.5" style={{ color: VERDICT_VAR[r.verdict] }}>
                        {VERDICT_GLYPH[r.verdict]}
                      </span>
                      {r.verdictLabel}
                      {r.weaker && ` ${R.weaker}`}
                      {r.jump && ` ${R.jump}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.notes.map((n) => (
            <p key={n} className="mt-1.5 text-[12px] text-ink-3">
              {n}
            </p>
          ))}
        </div>
      );
    case 'link':
      return (
        <p className="text-[13px] text-ink-2">
          {b.label}{' '}
          <a href={b.url} target="_blank" rel="noreferrer" className="break-all text-accent hover:underline">
            {b.display ?? b.url}
          </a>
        </p>
      );
  }
}

/** The report as it will appear in the PDF, readable on screen. */
export function ReportView({ doc }: { doc: ReportDoc }) {
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-1 p-4 sm:p-6" data-testid="sherlock-report">
      <div>
        <div className="eyebrow text-accent">{doc.eyebrow}</div>
        <h3 className="text-2xl font-semibold">{doc.title}</h3>
        <p className="text-ink-2">{doc.subtitle}</p>
      </div>
      {doc.blocks.map((b, i) => (
        <BlockView key={i} b={b} />
      ))}
      <p className="border-t border-line pt-2 text-[11px] text-ink-3">{doc.footer}</p>
    </div>
  );
}
