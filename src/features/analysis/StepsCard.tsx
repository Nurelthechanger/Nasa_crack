import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { VERDICT_GLYPH } from '../../components/Stamp';
import { fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { directionColor } from '../../lib/palette';
import type { Verdict } from '../../stats/analyze';
import { reportNumbers, type ModelResult } from './model';

const VERDICT_VAR: Record<Verdict, string> = {
  significant: 'var(--stamp-sig)',
  suggestive: 'var(--stamp-sug)',
  'not-significant': 'var(--stamp-ns)',
  insufficient: 'var(--ink-3)',
};

export type StepTarget = 'variable' | 'region' | 'period' | 'chart' | 'verdict';

/** Yearly values with the fitted trend line — a glance, not a chart (the full chart is below). */
function Sparkline({ m }: { m: ModelResult }) {
  const [w0, w1] = m.chart.window;
  const pts = m.chart.annual.filter((p): p is [number, number] => p[1] !== null && p[0] >= w0 && p[0] <= w1);
  const tr = m.chart.trend;
  if (pts.length < 3 || tr.length < 2) return null;
  const ends = [tr[0], tr[tr.length - 1]];
  const ys = [...pts.map((p) => p[1]), ...ends.map((p) => p[1])];
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const W = 240;
  const H = 40;
  const x = (ms: number) => ((ms - w0) / (w1 - w0)) * W;
  const y = (v: number) => H - 3 - ((v - lo) / (hi - lo || 1)) * (H - 6);
  const path = (list: [number, number][]) => list.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true">
      <path d={path(pts)} fill="none" stroke="var(--ink-3)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={path(ends)} fill="none" stroke="var(--series-trend)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

function Arrow({ up, color }: { up: boolean; color: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0" style={up ? undefined : { transform: 'scaleY(-1)' }}>
      <path d="M5 15 15 5M8 5h7v7" />
    </svg>
  );
}

function Step({ n, q, span, action, glyph = '›', onAction, children, testId, style, stepNo }: { n: number; stepNo: string; q: string; span: string; action: string; glyph?: string; onAction: () => void; children: React.ReactNode; testId?: string; style?: React.CSSProperties }) {
  return (
    <div className={`group relative min-w-0 bg-surface-1 px-4 py-3.5 hover:bg-surface-2 ${span}`} data-testid={testId} style={style}>
      <dt className="flex items-start gap-2 text-[12px] leading-tight text-ink-3">
        <span className="num mt-px inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-line-strong text-[10px] text-ink-2" aria-hidden="true">
          {n}
        </span>
        <span className="min-w-0 flex-1 pt-px">
          <span className="sr-only">{stepNo}: </span>
          {q}
        </span>
        {/* one control per step: the button is stretched over the whole cell */}
        <button type="button" onClick={onAction} className="shrink-0 rounded text-[14px] leading-none text-ink-3 after:absolute after:inset-0 after:content-[''] group-hover:text-accent">
          <span className="sr-only">{action}</span>
          <span aria-hidden="true">{glyph}</span>
        </button>
      </dt>
      {children}
    </div>
  );
}

/**
 * The five steps the challenge asks for — variable, region, time period, the
 * time series ("does it appear to have a trend?") and its significance — as one
 * strip: three choices on top, what the data say below. Every step jumps to
 * its control.
 */
export function StepsCard({ m, code, where, onGo }: { m: ModelResult; code: VarCode; where: { title: string; sub: string }; onGo: (target: StepTarget) => void }) {
  const t = useT();
  const s = t.steps;
  const meta = CATALOG[code];
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  const testable = tr.verdict !== 'insufficient' && !tr.warnings.includes('constant');
  const per = (x: number) => withUnits(fmtSigned(x), meta.annualUnits);
  const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
  const snr = Math.abs(tr.signalToNoise);
  const strength = snr >= 2 ? 'clear' : snr >= 1 ? 'slight' : 'none';
  const value = 'mt-1.5 font-semibold leading-tight text-ink-1';
  const sub = 'mt-1 text-[12px] leading-snug text-ink-3';
  const vColor = VERDICT_VAR[tr.verdict];
  return (
    <section className="panel panel-hero overflow-hidden" aria-labelledby="steps-heading" data-tour="answer">
      <h2 id="steps-heading" className="eyebrow px-4 pb-2.5 pt-3.5 font-sans !tracking-normal">
        {s.title}
      </h2>
      <dl className="grid grid-cols-6 gap-px border-t border-line bg-line">
        <Step n={1} stepNo={s.stepNo(1)} q={s.variable} span="col-span-3 md:col-span-2" action={s.changeVariable} onAction={() => onGo('variable')}>
          <dd className={`${value} text-[16px]`}>{t.vars[code].name}</dd>
          <dd className={sub}>{t.sources[meta.source].label}</dd>
        </Step>
        <Step n={2} stepNo={s.stepNo(2)} q={s.region} span="col-span-3 md:col-span-2" action={s.changeRegion} onAction={() => onGo('region')} testId="step-region">
          <dd className={`${value} line-clamp-2 break-words text-[16px]`}>{where.title}</dd>
          <dd className={sub}>{where.sub}</dd>
        </Step>
        <Step n={3} stepNo={s.stepNo(3)} q={s.period} span="col-span-6 md:col-span-2" action={s.changePeriod} onAction={() => onGo('period')}>
          <dd className={`${value} num text-[16px]`}>
            {m.period[0]}–{m.period[1]}
          </dd>
          <dd className={sub}>{s.years(m.period[1] - m.period[0] + 1)}</dd>
        </Step>
        <Step n={4} stepNo={s.stepNo(4)} q={s.series} span="col-span-6 md:col-span-3" action={s.seeChart} glyph="↓" onAction={() => onGo('chart')} testId="answer-how-much">
          {testable ? (
            <>
              <dd className="mt-2">
                <Sparkline m={m} />
              </dd>
              <dd className={`${value} text-[15px]`}>{flat ? s.flat : s.looks(r.perDecade > 0 ? 'up' : 'down', strength)}</dd>
              {!flat && (
                <dd className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-ink-2">
                  <Arrow up={r.perDecade > 0} color={directionColor(Math.sign(r.perDecade), code)} />
                  <span className="font-semibold text-ink-1">{per(r.perDecade)}</span> {t.common.perDecade}
                  <span className="pl-1 text-ink-3">{s.total(per(r.total), Math.round(tr.xStart), Math.round(tr.xEnd))}</span>
                </dd>
              )}
            </>
          ) : (
            <dd className={`${value} text-[16px]`}>{t.common.unknown}</dd>
          )}
        </Step>
        <Step n={5} stepNo={s.stepNo(5)} q={s.significance} span="col-span-6 md:col-span-3" action={s.seeEvidence} glyph="↓" onAction={() => onGo('verdict')} testId="answer-significant" style={{ boxShadow: `inset 3px 0 0 ${vColor}` }}>
          <dd className={`${value} display mt-3 flex items-baseline gap-2 text-[40px] !font-bold !leading-none`} style={{ color: vColor }}>
            <span aria-hidden="true">{VERDICT_GLYPH[tr.verdict]}</span>
            <span className={tr.verdict === 'suggestive' || tr.verdict === 'insufficient' ? 'text-[24px]' : ''}>{s.sig[tr.verdict]}</span>
          </dd>
          {testable && <dd className={`${sub} mt-1.5 text-[13px]`}>{s.sigSub(fmtPEq(tr.p), tr.agreement === 'agree')}</dd>}
          {testable && <dd className={sub}>{t.verdict.explain[tr.verdict]}</dd>}
        </Step>
      </dl>
    </section>
  );
}
