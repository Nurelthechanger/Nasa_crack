import { useState } from 'react';
import { CATALOG, spansSourceChange, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { VerdictLabel } from '../../components/VerdictLabel';
import { Term } from '../../components/Term';
import { Icon } from '../../components/Icon';
import { changeUnits, fmt, fmtP, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { reportNumbers, type ModelResult } from './model';
import { useStore } from '../../state/store';
import { plainSentences, verdictMeaning } from './plainSentences';
import { DecadeDots } from './DecadeDots';

/** One number of the table. Its units are smaller, and go to the next line where the column is narrow. */
function Figure({ label, value, units, sub }: { label: React.ReactNode; value: string; units?: string; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line p-3.5 sm:p-4">
      <div className="text-[13px] leading-tight text-ink-3">{label}</div>
      <div className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.02em]">
        {value} {units && <span className="whitespace-nowrap text-[14px] font-normal tracking-normal text-ink-2">{units}</span>}
      </div>
      {sub && <div className="mt-1 text-[13px] text-ink-3">{sub}</div>}
    </div>
  );
}

/** Something to be careful about. The icon is the only colour that is not a finding. */
function Caution({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex max-w-[75ch] gap-2.5 text-[14px] text-ink-1">
      <Icon name="warning" size={16} className="mt-[3px] shrink-0 text-warn" />
      <div>{children}</div>
    </li>
  );
}

/** What the panel needs to know about the series (catalog variable or uploaded file). */
export interface SeriesInfo {
  name: string;
  /** What rises or falls, when the name does not fit the sentence. */
  subject?: string;
  annualUnits: string;
  homogeneousFrom?: number;
}

export function useSeriesInfo(code: VarCode): SeriesInfo {
  const t = useT();
  const meta = CATALOG[code];
  return { name: t.vars[code].name, subject: t.varSubject[code], annualUnits: meta.annualUnits, homogeneousFrom: meta.homogeneousFrom };
}

export function Headline({ m, code, info: infoIn, small = false }: { m: ModelResult; code?: VarCode; info?: SeriesInfo; small?: boolean }) {
  const t = useT();
  const fallback = useSeriesInfo(code ?? 'T2M');
  const meta = infoIn ?? fallback;
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  if (tr.warnings.includes('constant')) return <p className="text-ink-2">{t.verdict.constant}</p>;
  if (tr.verdict === 'insufficient') return <p className="text-ink-2">{t.verdict.explain.insufficient}</p>;
  const perDecade = withUnits(fmtSigned(r.perDecade), meta.annualUnits);
  const total = withUnits(fmtSigned(r.total), meta.annualUnits);
  const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
  return (
    <div className="space-y-2">
      <p className={`max-w-[40ch] font-semibold leading-[1.25] tracking-[-0.025em] ${small ? 'text-[22px]' : 'text-[24px] sm:text-[30px]'}`}>
        {t.verdict.headline({
          name: meta.subject ?? meta.name,
          dir: flat ? 'flat' : r.perDecade > 0 ? 'risen' : 'fallen',
          perDecade,
          since: m.period[0],
          total,
          from: Math.round(tr.xStart),
          to: Math.round(tr.xEnd),
        })}
      </p>
      <p className="max-w-[65ch] text-[16px] text-ink-2">
        {t.verdict.chance(tr.p, tr.verdict === 'significant')}{' '}
        <span className="whitespace-nowrap text-ink-3">({fmtPEq(tr.p)})</span>
      </p>
    </div>
  );
}

/** The numbers below, translated into short sentences (all wording in en.ts). */
function PlainWords({ m, units }: { m: ModelResult; units: string }) {
  const t = useT();
  const items = plainSentences(m, units, t);
  return (
    <div className="min-w-0" data-testid="plain-words">
      <h4 className="mb-2 text-[17px] font-semibold">{t.plain.title}</h4>
      <ul className="space-y-3 text-[15px] leading-normal text-ink-2">
        {items.map((it) => (
          <li key={it.key} data-fact={it.key}>
            {it.warn && <Icon name="warning" size={15} className="mr-1.5 inline -translate-y-px text-warn" />}
            {it.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StatsPanel({ m, code, info: infoIn }: { m: ModelResult; code?: VarCode; info?: SeriesInfo }) {
  const t = useT();
  const [details, setDetails] = useState(false);
  const fallback = useSeriesInfo(code ?? 'T2M');
  const meta = infoIn ?? fallback;
  const tr = m.analysis.trend;
  const constant = tr.warnings.includes('constant');
  const r = reportNumbers(m);
  const u = meta.annualUnits;
  const sm = m.analysis.seasonal;
  const solarStepActive = spansSourceChange(meta.homogeneousFrom, m.period);

  return (
    <section className="section" aria-labelledby="verdict-heading" data-tour="verdict">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h3 id="verdict-heading" className="text-[16px] font-normal text-ink-2">
          {t.explore.resultTitle}
        </h3>
        {!constant && <VerdictLabel verdict={tr.verdict} key={`${meta.name}-${m.period.join('-')}-${tr.verdict}`} className="rounded-full bg-surface-2 px-4 py-2 text-[15px] font-semibold" />}
      </div>
      <Headline m={m} info={meta} />
      {!constant && (
        <p className="mt-2 text-[14px] text-ink-3">
          <Term id="significance">{t.glossary.significance.term}</Term>: {verdictMeaning(tr, t)}
        </p>
      )}

      {tr.verdict !== 'insufficient' && (
        <div className="mt-7 grid gap-x-10 gap-y-7 xl:grid-cols-2">
          <PlainWords m={m} units={u} />
          <DecadeDots annual={m.annualRecords} units={u} />
        </div>
      )}

      {tr.verdict !== 'insufficient' && (
        <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
          <Figure
            label={
              <>
                <Term id="trend">{t.stats.slope}</Term>, {t.common.perDecade}
              </>
            }
            value={fmtSigned(r.perDecade)}
            units={changeUnits(u)}
            sub={
              <>
                <Term id="confidence-interval">95% CI</Term> [{fmtSigned(r.ci[0])}, {fmtSigned(r.ci[1])}]
              </>
            }
          />
          <Figure label={t.stats.total} value={fmtSigned(r.total)} units={changeUnits(u)} sub={`${Math.round(tr.xStart)}–${Math.round(tr.xEnd)}`} />
          <Figure
            label={<Term id="p-value">{t.stats.pAdj}</Term>}
            value={fmtP(tr.p)}
            sub={
              <>
                {t.stats.plainOls} {fmtP(tr.ols.p)}
              </>
            }
          />
          <Figure
            label={<Term id="mann-kendall">{t.stats.mk}</Term>}
            value={fmtPEq(tr.mk.p)}
            sub={
              <>
                τ = {fmt(tr.mk.tau, 2)}, {t.verdict.label[tr.mkVerdict].toLowerCase()}
              </>
            }
          />
          <Figure
            label={<Term id="sens-slope">{t.stats.sen}</Term>}
            value={fmtSigned(r.sen)}
            units={changeUnits(u)}
            sub={`[${fmtSigned(r.senCi[0])}, ${fmtSigned(r.senCi[1])}]`}
          />
          <Figure label={<Term id="signal-to-noise">{t.stats.snr}</Term>} value={fmt(tr.signalToNoise, 1)} sub={`R² = ${fmt(tr.ols.r2, 2)}`} />
        </div>
      )}

      {(tr.warnings.filter((w) => w !== 'methods-disagree').length > 0 || solarStepActive) && (
        <ul className="mt-5 space-y-3" aria-label={t.stats.warningsLabel}>
          {solarStepActive && <Caution>{t.solarStepActive}</Caution>}
          {tr.warnings
            .filter((w) => w !== 'methods-disagree' && w !== 'constant')
            .map((w) => (
              <Caution key={w}>
                {w === 'possible-step' ? <Term id="step-change">{t.glossary['step-change'].term}</Term> : null} {t.warnings[w]}
                {w === 'possible-step' && tr.step && (
                  <span className="block pt-1 text-ink-3">{t.stepDetail(Math.round(tr.step.breakX), withUnits(fmtSigned(tr.step.stepSize * m.displayScale), u))}</span>
                )}
              </Caution>
            ))}
        </ul>
      )}

      {tr.verdict !== 'significant' && tr.verdict !== 'insufficient' && (
        <div className="mt-6 max-w-[75ch]" data-tour="yts">
          <h4 className="mb-1.5 font-semibold">{t.yts.title}</h4>
          <p className="text-ink-2">{tr.yearsToSignificance ? t.yts.projection(Math.ceil(tr.yearsToSignificance.year)) : t.yts.never}</p>
          <p className="mt-1.5 text-[13px] text-ink-3">{t.yts.caveat}</p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {tr.verdict !== 'insufficient' && (
          <button type="button" className="btn" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
            {details ? t.common.showLess : t.common.showMore}
            <Icon name="down" size={16} className={details ? 'rotate-180' : ''} />
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => {
            useStore.getState().setMode('learn');
            setTimeout(() => document.getElementById('methods')?.scrollIntoView({ block: 'start' }), 300);
          }}
        >
          {t.stats.methods}
        </button>
      </div>
      {details && tr.verdict !== 'insufficient' && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[13px] text-ink-2 [&>dt]:text-ink-3">
          <dt>{t.stats.n}</dt>
          <dd>{tr.n}</dd>
          <dt>
            <Term id="autocorrelation">{t.stats.r1}</Term>
          </dt>
          <dd>r₁ = {fmt(tr.adj.r1, 2)}</dd>
          <dt>
            <Term id="effective-sample-size">{t.stats.nEff}</Term>
          </dt>
          <dd>{fmt(tr.adj.nEff, 1)}</dd>
          <dt>{t.stats.pRaw}</dt>
          <dd>{fmtP(tr.ols.p)} (t = {fmt(tr.ols.t, 2)}, df = {tr.ols.df})</dd>
          <dt>{t.stats.pAdj}</dt>
          <dd>
            {fmtP(tr.p)} (t = {fmt(tr.adj.t, 2)}, df = {fmt(tr.adj.df, 1)})
          </dd>
          <dt>Mann-Kendall S / Var(S)</dt>
          <dd>
            {tr.mk.s} / {fmt(tr.mk.varS, 0)}, Z = {fmt(tr.mk.z, 2)}
          </dd>
          <dt>{t.stats.mkModified}</dt>
          <dd>p = {fmtP(tr.mkModified.p)}</dd>
          {sm && (
            <>
              <dt>{t.stats.smk}</dt>
              <dd>
                p = {fmtP(sm.p)}, {t.stats.smkSlope.toLowerCase()} {withUnits(fmtSigned(r.seasonalSen), u)} {t.common.perDecade}
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
