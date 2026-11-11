import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { VERDICT_GLYPH } from '../../components/Stamp';
import { fmtLatLon, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { directionColor } from '../../lib/palette';
import type { Verdict } from '../../stats/analyze';
import { reportNumbers, type ModelResult } from './model';

const VERDICT_VAR: Record<Verdict, string> = {
  significant: 'var(--stamp-sig)',
  suggestive: 'var(--stamp-sug)',
  'not-significant': 'var(--stamp-ns)',
  insufficient: 'var(--ink-3)',
};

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
  const W = 160;
  const H = 34;
  const x = (ms: number) => ((ms - w0) / (w1 - w0)) * W;
  const y = (v: number) => H - 3 - ((v - lo) / (hi - lo || 1)) * (H - 6);
  const path = (list: [number, number][]) => list.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-2 h-[34px] w-full max-w-[220px]" aria-hidden="true">
      <path d={path(pts)} fill="none" stroke="var(--ink-3)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={path(ends)} fill="none" stroke="var(--series-trend)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

function Arrow({ up, color }: { up: boolean; color: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0" style={up ? undefined : { transform: 'scaleY(-1)' }}>
      <path d="M5 15 15 5M8 5h7v7" />
    </svg>
  );
}

function Cell({ q, children, testId, style }: { q: string; children: React.ReactNode; testId?: string; style?: React.CSSProperties }) {
  return (
    <div className="min-w-0 bg-surface-1 px-4 py-3.5" data-testid={testId} style={style}>
      <dt className="text-[12px] leading-tight text-ink-3">{q}</dt>
      {children}
    </div>
  );
}

/**
 * The challenge's four questions — what is changing, where, by how much, is it
 * significant — answered in one row for the current place and variable.
 */
export function AnswerCard({ m, code, placeName, place, onChangeVar }: { m: ModelResult; code: VarCode; placeName: string; place: { lat: number; lon: number }; onChangeVar?: () => void }) {
  const t = useT();
  const meta = CATALOG[code];
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  const testable = tr.verdict !== 'insufficient' && !tr.warnings.includes('constant');
  const per = (x: number) => withUnits(fmtSigned(x), meta.annualUnits);
  const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
  const km = meta.source === 'srb-ceres' ? 110 : 50;
  const value = 'mt-1.5 font-semibold leading-tight text-ink-1';
  const sub = 'mt-1 text-[12px] leading-snug text-ink-3';
  const vColor = VERDICT_VAR[tr.verdict];
  return (
    <section className="panel panel-hero overflow-hidden" aria-labelledby="answer-heading" data-tour="answer">
      <h3 id="answer-heading" className="eyebrow px-4 pb-2.5 pt-3">
        {t.answer.title}
      </h3>
      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line xl:grid-cols-[1fr_1fr_1.25fr_1.1fr]">
        <Cell q={t.answer.what}>
          <dd className={`${value} text-[17px]`}>{t.vars[code].name}</dd>
          <dd className={sub}>{t.sources[meta.source].label}</dd>
          {onChangeVar && (
            <dd className="mt-1.5 text-[12px]">
              <button type="button" onClick={onChangeVar} className="text-accent hover:underline">
                {t.answer.changeVar}
              </button>
            </dd>
          )}
        </Cell>
        <Cell q={t.answer.where}>
          <dd className={`${value} line-clamp-2 break-words text-[17px]`}>{placeName}</dd>
          <dd className={sub}>{t.answer.whereSub(fmtLatLon(place.lat, place.lon), km)}</dd>
        </Cell>
        <Cell q={t.answer.howMuch} testId="answer-how-much">
          {testable ? (
            <>
              <dd className={`${value} flex flex-wrap items-center gap-x-2 text-[24px]`}>
                {flat ? (
                  <span className="text-[17px]">{t.answer.flat}</span>
                ) : (
                  <>
                    <Arrow up={r.perDecade > 0} color={directionColor(Math.sign(r.perDecade), code)} />
                    <span>{per(r.perDecade)}</span>
                    <span className="text-[13px] font-normal text-ink-2">{t.common.perDecade}</span>
                  </>
                )}
              </dd>
              <dd className={sub}>{t.answer.total(per(r.total), Math.round(tr.xStart), Math.round(tr.xEnd))}</dd>
              <dd>
                <Sparkline m={m} />
              </dd>
            </>
          ) : (
            <dd className={`${value} text-[17px]`}>{t.common.unknown}</dd>
          )}
        </Cell>
        <Cell q={t.answer.significant} testId="answer-significant" style={{ boxShadow: `inset 3px 0 0 ${vColor}` }}>
          <dd className={`${value} flex items-baseline gap-2 text-[24px]`} style={{ color: vColor }}>
            <span aria-hidden="true">{VERDICT_GLYPH[tr.verdict]}</span>
            <span className={tr.verdict === 'significant' || tr.verdict === 'not-significant' ? '' : 'text-[17px]'}>{t.answer.sig[tr.verdict]}</span>
          </dd>
          {testable && <dd className={sub}>{t.answer.sigSub(fmtPEq(tr.p), tr.agreement === 'agree')}</dd>}
        </Cell>
      </dl>
    </section>
  );
}
