import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { Icon, type IconName } from '../../components/Icon';
import { YearBars, type YearBarsProps } from '../../components/YearBars';
import { changeUnits, fmt, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { toneColor } from '../../lib/palette';
import { reportNumbers, type ModelResult } from './model';
import { verdictShort } from './plainSentences';
import { THEME_ICON } from './themeIcons';

export type StepTarget = 'variable' | 'region' | 'period' | 'chart' | 'verdict';

/** The yearly values of the period with the fitted trend (the full chart is below). */
export function Glance({ m, code, label, words }: { m: ModelResult; code: VarCode } & Partial<Pick<YearBarsProps, 'label' | 'words'>>) {
  const t = useT();
  const { anomalies, trend } = m.chart;
  if (trend.length < 2) return null;
  // the chart counts in monthly units, and from the mean of the period when it shows anomalies
  const usual = m.annualRecords.reduce((s, a) => s + a.value, 0) / (m.annualRecords.length || 1);
  const annual = (v: number) => v * m.factor + (anomalies ? usual : 0);
  return (
    <div className="my-4">
      <YearBars
        key={`${code}-${m.annualRecords[0]?.value}-${m.period.join('-')}`}
        years={m.annualRecords.map((a) => [a.year, a.value])}
        code={code}
        verdict={m.chart.verdict}
        line={[annual(trend[0][1]), annual(trend[trend.length - 1][1])]}
        units={CATALOG[code].annualUnits}
        decimals={CATALOG[code].decimals}
        height={128}
        words={words}
        label={label ?? t.scan.sparkLabel(t.vars[code].name)}
      />
    </div>
  );
}

/** One of the three choices. The whole tile is a button that jumps to its control. */
function Choice({ n, q, icon, value, sub, action, onAction, testId }: { n: number; q: string; icon: IconName; value: string; sub: string; action: string; onAction: () => void; testId?: string }) {
  const t = useT();
  return (
    <li className="min-w-0" data-testid={testId}>
      <button type="button" onClick={onAction} className="tile group flex h-full w-full items-center gap-3 px-3.5 py-2.5 sm:items-start sm:p-4">
        <span className="grid min-w-0 flex-1 grid-cols-[1fr_auto] gap-x-3 sm:block">
          <span className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <span className="sr-only">{t.steps.stepNo(n)}: </span>
            <span className="num" aria-hidden="true">
              {n}
            </span>
            {q}
            <span className="sr-only">. {action}</span>
          </span>
          <span className="order-3 col-span-2 mt-0.5 flex min-w-0 items-center gap-2 text-[17px] font-semibold leading-snug sm:mt-1">
            <Icon name={icon} size={18} className="text-ink-3 sm:hidden xl:block" />
            <span className="min-w-0 break-words">{value}</span>
          </span>
          <span className="order-2 text-right text-[13px] leading-snug text-ink-3 sm:mt-0.5 sm:block sm:text-left">{sub}</span>
        </span>
        <Icon name="down" size={18} className="text-ink-3 group-hover:text-ink-1" />
      </button>
    </li>
  );
}

/** One of the two answers, with the way to what stands behind it. */
function Answer({ n, q, action, onAction, children, className = '', testId }: { n: number; q: string; action: string; onAction: () => void; children: React.ReactNode; className?: string; testId: string }) {
  const t = useT();
  return (
    <li className={`flex min-w-0 flex-col items-start ${className}`} data-testid={testId}>
      <p className="flex gap-1.5 text-[15px] leading-snug text-ink-2">
        <span className="sr-only">{t.steps.stepNo(n)}: </span>
        <span className="num" aria-hidden="true">
          {n}
        </span>
        {q}
      </p>
      <div className="w-full">{children}</div>
      <button type="button" onClick={onAction} className="link mt-3 inline-flex items-center gap-1.5 text-[14px]">
        {action}
        <Icon name="down" size={15} />
      </button>
    </li>
  );
}

/**
 * The five steps the challenge asks for: variable, region and time period (the
 * three choices), the time series ("does it appear to have a trend?") and its
 * significance (the two answers).
 */
export function StepsCard({ m, code, where, isRegion = false, onGo }: { m: ModelResult; code: VarCode; where: { title: string; sub: string }; isRegion?: boolean; onGo: (target: StepTarget) => void }) {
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
  const answer = 'display text-[46px] leading-[1.1] sm:text-[56px]';
  const units = 'text-[17px] text-ink-2 sm:text-[19px]';
  return (
    <section aria-labelledby="steps-heading" data-tour="answer">
      <h2 id="steps-heading" className="sr-only">
        {s.title}
      </h2>
      <ol className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <Choice n={1} q={s.variable} icon={THEME_ICON[meta.themes[0]]} value={t.vars[code].name} sub={t.sources[meta.source].label} action={s.changeVariable} onAction={() => onGo('variable')} />
        <Choice n={2} q={s.region} icon={isRegion ? 'region' : 'pin'} value={where.title} sub={where.sub} action={s.changeRegion} onAction={() => onGo('region')} testId="step-region" />
        <Choice n={3} q={s.period} icon="time" value={`${m.period[0]}–${m.period[1]}`} sub={s.years(m.period[1] - m.period[0] + 1)} action={s.changePeriod} onAction={() => onGo('period')} />
      </ol>
      <ol start={4} className="mt-6 grid gap-x-10 gap-y-7 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <Answer n={4} q={s.series} action={s.seeChart} onAction={() => onGo('chart')} testId="answer-how-much">
          {testable ? (
            <>
              <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
                <span className={answer} style={{ color: toneColor(m.chart.tone) }}>
                  {fmtSigned(r.perDecade)}
                </span>
                <span className={units}>
                  {changeUnits(meta.annualUnits)} {t.common.perDecade}
                </span>
              </p>
              <Glance m={m} code={code} />
              <p className="leading-snug text-ink-1">
                {flat ? s.flat : s.looks(r.perDecade > 0 ? 'up' : 'down', strength)}
                {!flat && <span className="text-ink-2">, {s.total(withUnits(fmtSigned(r.total), meta.annualUnits), Math.round(tr.xStart), Math.round(tr.xEnd))}</span>}
              </p>
            </>
          ) : constant ? (
            <>
              <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
                <span className={answer}>{s.always(fmt(always, Number.isInteger(always) ? 0 : undefined))}</span>
                <span className={units}>{meta.annualUnits === '0–1' ? '' : meta.annualUnits}</span>
              </p>
              <p className="mt-2.5 leading-snug text-ink-2">{s.alwaysSub}</p>
            </>
          ) : (
            <p className={`${answer} mt-1.5`}>{t.common.unknown}</p>
          )}
        </Answer>
        <Answer n={5} q={s.significance} action={s.seeEvidence} onAction={() => onGo('verdict')} testId="answer-significant">
          <p className={`${answer} mt-1.5`}>{constant ? s.nothing : s.sig[tr.verdict]}</p>
          {testable && (
            <>
              <p className="mt-3 leading-snug text-ink-1">{verdictShort(tr, t)}</p>
              <p className="mt-1.5 text-[14px] leading-snug text-ink-3">{s.sigSub(fmtPEq(tr.p), tr.agreement === 'agree')}</p>
            </>
          )}
        </Answer>
      </ol>
    </section>
  );
}
