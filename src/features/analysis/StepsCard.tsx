import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { changeUnits, fmt, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { toneColor, VERDICT_DASH } from '../../lib/palette';
import { reportNumbers, type ModelResult } from './model';
import { verdictMeaning } from './plainSentences';

export type StepTarget = 'variable' | 'region' | 'period' | 'chart' | 'verdict';

/** Yearly values with the fitted trend line: a glance, not a chart (the full chart is below). */
function Glance({ m }: { m: ModelResult }) {
  const [w0, w1] = m.chart.window;
  const pts = m.chart.annual.filter((p): p is [number, number] => p[1] !== null && p[0] >= w0 && p[0] <= w1);
  const tr = m.chart.trend;
  if (pts.length < 3 || tr.length < 2) return null;
  const ends = [tr[0], tr[tr.length - 1]];
  const ys = [...pts, ...ends].map((p) => p[1]);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const W = 240;
  const H = 48;
  const x = (ms: number) => ((ms - w0) / (w1 - w0)) * W;
  const y = (v: number) => H - 3 - ((v - lo) / (hi - lo || 1)) * (H - 6);
  const path = (list: [number, number][]) => list.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="my-2.5 block h-12 w-full" aria-hidden="true">
      <path d={path(pts)} fill="none" stroke="var(--line-strong)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={path(ends)} fill="none" stroke={toneColor(m.chart.tone)} strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeDasharray={VERDICT_DASH[m.chart.verdict]?.join(' ')} />
    </svg>
  );
}

/** One step. The whole cell is a single button that jumps to its control. */
function Step({ n, q, action, onAction, children, choice = false, testId }: { n: number; q: string; action: string; onAction: () => void; children: React.ReactNode; /** One of the three choices, not an answer: label beside the value on a phone. */ choice?: boolean; testId?: string }) {
  const t = useT();
  return (
    <li className={`group relative min-w-0 border-t border-line sm:pr-6 ${choice ? 'py-2.5 max-sm:grid max-sm:grid-cols-[8rem_1fr] sm:col-span-2 sm:py-4' : 'py-4 sm:col-span-3'}`} data-testid={testId}>
      <p className="flex items-baseline gap-2 text-[13px] leading-snug text-ink-3 group-hover:text-ink-1 max-sm:pt-0.5">
        <span className="num" aria-hidden="true">
          {n}
        </span>
        <button type="button" onClick={onAction} className="text-left after:absolute after:inset-0 after:content-['']">
          <span className="sr-only">{t.steps.stepNo(n)}: </span>
          {q}
          <span className="sr-only">. {action}</span>
        </button>
      </p>
      <div className={choice ? 'min-w-0 sm:mt-1' : ''}>{children}</div>
    </li>
  );
}

/**
 * The five steps the challenge asks for: variable, region and time period (the
 * three choices), the time series ("does it appear to have a trend?") and its
 * significance (the two answers).
 */
export function StepsCard({ m, code, where, onGo }: { m: ModelResult; code: VarCode; where: { title: string; sub: string }; onGo: (target: StepTarget) => void }) {
  const t = useT();
  const s = t.steps;
  const meta = CATALOG[code];
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  const constant = tr.warnings.includes('constant'); // never any snow, never any frost
  const always = m.annualRecords[0]?.value ?? 0;
  const testable = tr.verdict !== 'insufficient' && !constant;
  const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
  const snr = Math.abs(tr.signalToNoise);
  const strength = snr >= 2 ? 'clear' : snr >= 1 ? 'slight' : 'none';
  const value = 'link link-group text-[16px] font-semibold leading-snug sm:text-[17px]';
  const sub = 'text-[13px] leading-snug text-ink-3';
  const answer = 'display mt-1 text-[38px] leading-[1.15] sm:text-[44px]';
  const units = 'text-[16px] text-ink-2 sm:text-[18px]';
  return (
    <section aria-labelledby="steps-heading" data-tour="answer">
      <h2 id="steps-heading" className="sr-only">
        {s.title}
      </h2>
      <ol className="grid sm:grid-cols-6">
        <Step n={1} q={s.variable} action={s.changeVariable} onAction={() => onGo('variable')} choice>
          <p className={value}>{t.vars[code].name}</p>
          <p className={`${sub} mt-1`}>{t.sources[meta.source].label}</p>
        </Step>
        <Step n={2} q={s.region} action={s.changeRegion} onAction={() => onGo('region')} testId="step-region" choice>
          <p className={`${value} break-words`}>{where.title}</p>
          <p className={`${sub} mt-1`}>{where.sub}</p>
        </Step>
        <Step n={3} q={s.period} action={s.changePeriod} onAction={() => onGo('period')} choice>
          <p className={`${value}`}>
            {m.period[0]}–{m.period[1]}
          </p>
          <p className={`${sub} mt-1`}>{s.years(m.period[1] - m.period[0] + 1)}</p>
        </Step>
        <Step n={4} q={s.series} action={s.seeChart} onAction={() => onGo('chart')} testId="answer-how-much">
          {testable ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={answer} style={{ color: toneColor(m.chart.tone) }}>
                  {fmtSigned(r.perDecade)}
                </span>
                <span className={units}>
                  {changeUnits(meta.annualUnits)} {t.common.perDecade}
                </span>
              </p>
              <Glance m={m} />
              <p className="text-[14px] leading-snug text-ink-2">
                {flat ? s.flat : s.looks(r.perDecade > 0 ? 'up' : 'down', strength)}
                {!flat && <span className="text-ink-3">, {s.total(withUnits(fmtSigned(r.total), meta.annualUnits), Math.round(tr.xStart), Math.round(tr.xEnd))}</span>}
              </p>
            </>
          ) : constant ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={answer}>{s.always(fmt(always, Number.isInteger(always) ? 0 : undefined))}</span>
                <span className={units}>{meta.annualUnits === '0–1' ? '' : meta.annualUnits}</span>
              </p>
              <p className="mt-2.5 text-[14px] leading-snug text-ink-2">{s.alwaysSub}</p>
            </>
          ) : (
            <p className={answer}>{t.common.unknown}</p>
          )}
        </Step>
        <Step n={5} q={s.significance} action={s.seeEvidence} onAction={() => onGo('verdict')} testId="answer-significant">
          <p className={answer}>{constant ? s.nothing : s.sig[tr.verdict]}</p>
          {testable && (
            <>
              <p className="mt-2.5 text-[14px] leading-snug text-ink-2">{s.sigSub(fmtPEq(tr.p), tr.agreement === 'agree')}</p>
              <p className="mt-1 text-[14px] leading-snug text-ink-3">{verdictMeaning(tr, t)}</p>
            </>
          )}
        </Step>
      </ol>
    </section>
  );
}
