import { useT } from '../../content/i18n';
import { Icon } from '../../components/Icon';
import { VERDICT_DASH, VerdictLabel, VerdictLine } from '../../components/VerdictLabel';
import { toneColor } from '../../lib/palette';
import type { Block, ChartData, ReportDoc } from './report';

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
    <figure className="my-3">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full overflow-visible" role="img" aria-label={note}>
        <path d={c.years.map((yr, i) => `${i ? 'L' : 'M'}${x(yr).toFixed(1)} ${y(c.values[i]).toFixed(1)}`).join(' ')} fill="none" stroke="var(--ink-3)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {c.trend && (
          <path d={`M0 ${y(c.trend[0]).toFixed(1)} L${W} ${y(c.trend[1]).toFixed(1)}`} fill="none" stroke={toneColor(c.tone)} strokeWidth="2.5" strokeDasharray={VERDICT_DASH[c.verdict]?.join(' ')} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        )}
      </svg>
      <figcaption className="mt-1.5 flex justify-between gap-3 text-[13px] text-ink-3">
        <span>{first}</span>
        <span className="text-center">{note}</span>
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
      return <h4 className="!mt-9 border-t border-line pt-4 text-[18px] font-semibold tracking-[-0.01em]">{b.text}</h4>;
    case 'paragraph':
      return <p className={`max-w-[75ch] ${b.muted ? 'text-[13px] text-ink-3' : ''}`}>{b.text}</p>;
    case 'bullets':
      return (
        <ul className="max-w-[75ch] list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">
          {b.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      );
    case 'meta':
      return (
        <dl className="grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-[8rem_minmax(0,75ch)]">
          {b.rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="text-ink-2 max-sm:mb-1.5">{v}</dd>
            </div>
          ))}
        </dl>
      );
    case 'tally':
      return (
        <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
          {b.items.map((i) => (
            <li key={i.verdict} className="flex items-baseline gap-3 text-[14px] text-ink-2">
              <span className="display text-[38px] leading-none text-ink-1">{i.value}</span>
              <VerdictLabel verdict={i.verdict} live={false} />
            </li>
          ))}
        </ul>
      );
    case 'finding': {
      const f = b.finding;
      return (
        <article className="!mt-6 border-t border-line pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h5 className="text-[16px] font-semibold">{f.title}</h5>
            <VerdictLabel verdict={f.verdict} live={false} className="text-[14px]" />
          </div>
          <p className="mt-2 max-w-[75ch] text-[14px] text-ink-3">
            {R.why}: {f.reason}
          </p>
          <p className="max-w-[75ch] text-[14px] text-ink-3">
            {R.what}: {f.definition}
          </p>
          <p className="mt-3 max-w-[60ch] text-[17px] font-medium leading-snug">{f.headline}</p>
          {f.chance && <p className="mt-1 max-w-[75ch] text-[14px] text-ink-2">{f.chance}</p>}
          {f.chart && <MiniChart c={f.chart} note={f.chartNote} />}
          {f.facts.length > 0 && (
            <ul className="max-w-[75ch] list-disc space-y-1 pl-5 text-[14px] text-ink-2 marker:text-ink-3">
              {f.facts.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {f.cautions.map((c) => (
            <p key={c} className="mt-3 flex max-w-[75ch] gap-2.5 text-[14px]">
              <Icon name="warning" size={16} className="mt-[3px] shrink-0 text-warn" />
              <span>
                <span className="font-semibold">{R.caution}:</span> {c}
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
            <table className="w-full text-[14px]">
              <thead className="text-left text-[13px] text-ink-3">
                <tr>
                  {b.head.map((h) => (
                    <th key={h} scope="col" className="border-b border-line-strong py-1.5 pr-4 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r) => (
                  <tr key={r.code} className="border-b border-line">
                    <th scope="row" className={`py-1.5 pr-4 text-left ${r.verdict === 'significant' && !r.weaker && !r.jump ? 'font-semibold' : 'font-normal'}`}>
                      {r.name}
                    </th>
                    <td className="num whitespace-nowrap py-1.5 pr-4 text-ink-2">{r.perDecade}</td>
                    <td className="num whitespace-nowrap py-1.5 pr-4 text-ink-2">{r.total}</td>
                    <td className="whitespace-nowrap py-1.5 text-ink-2">
                      <span className="inline-flex items-baseline gap-2">
                        <VerdictLine verdict={r.verdict} />
                        {r.verdictLabel}
                        {r.weaker && ` ${R.weaker}`}
                        {r.jump && ` ${R.jump}`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.notes.map((n) => (
            <p key={n} className="mt-2 max-w-[80ch] text-[13px] text-ink-3">
              {n}
            </p>
          ))}
        </div>
      );
    case 'link':
      return (
        <p className="text-[14px] text-ink-3">
          {b.label}{' '}
          <a href={b.url} target="_blank" rel="noreferrer" className="link break-all">
            {b.display ?? b.url}
          </a>
        </p>
      );
  }
}

/** The report as it will appear in the PDF, readable on screen. Its summary already stands at the top of the dialog. */
export function ReportView({ doc }: { doc: ReportDoc }) {
  return (
    <div className="section space-y-3" data-testid="sherlock-report">
      <div className="pb-2">
        <h3 className="text-[24px] font-medium leading-tight tracking-[-0.02em]">{doc.title}</h3>
        <p className="mt-0.5 text-ink-2">{doc.subtitle}</p>
      </div>
      {doc.blocks.map((b, i) => (b.kind === 'paragraph' && b.text === doc.summary ? null : <BlockView key={i} b={b} />))}
      <p className="!mt-8 border-t border-line pt-3 text-[13px] text-ink-3">{doc.footer}</p>
    </div>
  );
}
